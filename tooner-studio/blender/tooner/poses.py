# Tooner for Blender — the pose library.
# A pose is stored on the standard body, not on one character: for each bone, the direction it points in the
# character's own space (x = picture right, z = up, y = away from the camera) and how much it is stretched; plus how
# far the body moved (in character heights). So a pose saved from one character applies to any other — short or
# tall, 2D drawing or 3D model — and keeps that character's own proportions.
#
# Library: built-in poses ship in library/poses/*.json; poses you save go to your Blender user folder
# (…/scripts/tooner_library/poses). Both are plain JSON files: copy, share, edit, delete them freely.
import json
import math
import os

import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
BUILTIN = os.path.join(HERE, "library")
ORDER = ["root", "pelvis", "hips", "chest", "neck", "head", "hat", "shoulder.R", "shoulder.L", "upper_arm.R", "forearm.R", "hand.R", "upper_arm.L", "forearm.L", "hand.L",
         "thigh.R", "shin.R", "foot.R", "thigh.L", "shin.L", "foot.L"]
GROUPS = {   # body-part groups (apply a pose to only some of them; behaviours per group)
    "body": ["root", "pelvis", "hips", "chest", "shoulder.R", "shoulder.L"], "head": ["neck", "head"], "hat": ["hat"],
    "arms": ["upper_arm.R", "forearm.R", "upper_arm.L", "forearm.L"], "hands": ["hand.R", "hand.L"],
    "legs": ["thigh.R", "shin.R", "thigh.L", "shin.L"], "feet": ["foot.R", "foot.L"],
}
GROUP_OF = {b: g for g, bs in GROUPS.items() for b in bs}


def user_library():
    if _USER_LIB:
        return _USER_LIB[0]
    try:
        base = bpy.utils.user_resource("SCRIPTS", path="tooner_library", create=True)
    except Exception:
        base = os.path.join(os.path.expanduser("~"), ".tooner_library")
    _USER_LIB.append(base)
    return base


def library_dirs(kind):
    """built-in first, then yours (yours wins on the same name)"""
    out = [os.path.join(BUILTIN, kind)]
    u = os.path.join(user_library(), kind)
    if not os.path.isdir(u):
        os.makedirs(u, exist_ok=True)
    out.append(u)
    return out


_LIB_CACHE = {}


_CHECKED = {}
_USER_LIB = []


def _read_dir(d):
    """every pose / animation in one library folder: single-item files and bundles ({"kind": "bundle", "items": [...]})"""
    import time
    hit = _LIB_CACHE.get(d)
    if hit and time.time() - _CHECKED.get(d, 0) < 2.0:      # panels redraw constantly: look at the disk at most every 2 s
        return hit[1]
    _CHECKED[d] = time.time()
    stamp = tuple((f, os.path.getmtime(os.path.join(d, f))) for f in sorted(os.listdir(d)) if f.endswith(".json"))
    hit = _LIB_CACHE.get(d)
    if hit and hit[0] == stamp:
        return hit[1]
    items = {}
    for f, _ in stamp:
        path = os.path.join(d, f)
        try:
            data = json.load(open(path, encoding="utf-8"))
        except (OSError, ValueError):
            continue
        for it in (data.get("items", []) if data.get("kind") == "bundle" else [data]):
            it["_file"] = path
            items[it.get("name") or f[:-5]] = it
    _LIB_CACHE[d] = (stamp, items)
    return items


_MERGED = {}


def list_items(kind):
    """all poses / animations by name: built-in (incl. the Tooner library bundle), then yours (yours win on a name clash)"""
    parts = [_read_dir(d) for d in library_dirs(kind) if os.path.isdir(d)]
    key = tuple(id(p) for p in parts)
    hit = _MERGED.get(kind)
    if hit and hit[0] == key:
        return hit[1]
    items = {}
    for p in parts:
        items.update(p)
    _MERGED[kind] = (key, items)
    _FIND.clear()
    return items


_FIND = {}


def categories(kind):
    """category names in library order ("Mine" for your own, "Tooner for Blender" for the add-on's own)"""
    items = list_items(kind)
    key = ("cats", kind, id(items))
    if key in _FIND:
        return _FIND[key]
    out = []
    for it in items.values():
        c = category_of(it)
        if c not in out:
            out.append(c)
    _FIND[key] = out
    return out


def category_of(it):
    c = it.get("cat") or it.get("_cat")
    if c:
        return c
    f = it.get("_file", "")
    it["_cat"] = c = "Mine" if f.startswith(user_library()) else "Tooner for Blender"
    return c


def find(kind, category="All", query=""):
    """names in a category, matching every word of the search (name, tags, category)"""
    items = list_items(kind)
    key = (kind, category, query, id(items))
    if key in _FIND:
        return _FIND[key]
    words = query.lower().split()
    out = []
    for n, it in list_items(kind).items():
        if category not in ("All", "") and category_of(it) != category:
            continue
        hay = " ".join([n, str(it.get("tags", "")), category_of(it)]).lower()
        if all(w in hay for w in words):
            out.append(n)
    _FIND[key] = out
    return out


def save_item(kind, data):
    d = os.path.join(user_library(), kind)
    os.makedirs(d, exist_ok=True)
    safe = "".join(c if c.isalnum() or c in "-_ " else "_" for c in data["name"]).strip().replace(" ", "_")
    path = os.path.join(d, safe + ".json")
    json.dump(data, open(path, "w", encoding="utf-8"), indent=1)
    _CHECKED.clear()                       # show it in the library right away
    return path


# ---------------------------------------------------------------- reading / writing poses
def _height(rig):
    return float(rig.get("tooner_height", 1.3))


def _leg(rig):
    """the character's own hip height at rest (thigh + shin + foot drop), for moves stored in leg lengths"""
    b = rig.data.bones
    if "thigh.L" in b and "shin.L" in b:
        return (b["thigh.L"].head_local.z - min(b["shin.L"].tail_local.z, b["foot.L"].tail_local.z if "foot.L" in b else 1e9))
    return _height(rig) * 0.45


def _dir_of(spec):
    """a bone's target direction from a pose entry: "dir" [x, y, z], or "angle" (picture plane, degrees: 0 points
    down, +90 to picture right, 180 up)"""
    if "dir" in spec:
        return Vector(spec["dir"]).normalized()
    a = math.radians(spec.get("angle", 0.0))
    return Vector((math.sin(a), 0.0, -math.cos(a)))


def capture(rig, name, tags="", groups=None):
    """the rig's current pose as a library pose"""
    pose = {"name": name, "tags": tags, "bones": {}, "kind": "pose", "format": 1}
    arm = rig.data
    for pb in rig.pose.bones:
        if pb.name not in ORDER or pb.name == "root":
            continue
        if groups and GROUP_OF.get(pb.name) not in groups:
            continue
        d = (pb.tail - pb.head)
        rest = arm.bones[pb.name].length
        e = {"dir": [round(c, 5) for c in d.normalized()], "stretch": round(d.length / max(1e-6, rest), 4)}
        if abs(d.y) < 1e-4:
            e["angle"] = round(math.degrees(math.atan2(d.x, -d.z)), 2)
        pose["bones"][pb.name] = e
    h = _height(rig)
    r = rig.pose.bones.get("root")
    if r:
        mv = rig.data.bones["root"].matrix_local.to_3x3() @ r.location      # bone-local -> character space
        pose["move"] = [round(v / h, 5) for v in mv]
    return pose


def mirrored(pose):
    out = json.loads(json.dumps(pose))
    out["bones"] = {}
    for b, e in pose["bones"].items():
        nb = b[:-2] + (".L" if b.endswith(".R") else ".R") if b[-2:] in (".R", ".L") else b
        ne = dict(e)
        if "dir" in e:
            ne["dir"] = [-e["dir"][0], e["dir"][1], e["dir"][2]]
        if "angle" in e:
            ne["angle"] = -e["angle"]
        out["bones"][nb] = ne
    if "move" in out:
        out["move"][0] = -out["move"][0]
    out["name"] = pose.get("name", "") + " (mirrored)"
    return out


def swapped(pose):
    """the same pose with the left and right limbs traded, still facing the same way (the other step of a walk)"""
    out = json.loads(json.dumps(pose))
    out["bones"] = {}
    for b, e in pose["bones"].items():
        nb = b[:-2] + (".L" if b.endswith(".R") else ".R") if b[-2:] in (".R", ".L") else b
        out["bones"][nb] = dict(e)
    return out


def apply(rig, pose, amount=1.0, groups=None, exaggerate=1.0, mirror=False):
    """pose the rig (FK, parents first). amount blends from the current pose; exaggerate pushes each bone further
    from its rest direction; groups limits it to some body parts"""
    if mirror:
        pose = mirrored(pose)
    arm = rig.data
    bpy.context.view_layer.update()
    for name in ORDER:
        pb = rig.pose.bones.get(name)
        spec = pose["bones"].get(name)
        if not pb:
            continue
        if groups and GROUP_OF.get(name) not in groups:
            continue
        if name == "root":
            if "move" in pose:
                h = _leg(rig) if pose.get("move_unit") == "leg" else _height(rig)
                tgt = rig.data.bones["root"].matrix_local.to_3x3().inverted() @ (Vector(pose["move"]) * h)   # character space -> bone-local
                pb.location = pb.location.lerp(tgt, amount)
            continue
        if not spec:
            continue
        bone = arm.bones[name]
        rest_dir = (bone.tail_local - bone.head_local).normalized()
        want = _dir_of(spec)
        if exaggerate != 1.0:
            q = rest_dir.rotation_difference(want)
            ang, ax = q.angle * exaggerate, q.axis
            want = (Quaternion(ax, ang) @ rest_dir).normalized()
        cur = (pb.tail - pb.head).normalized()
        if amount < 1.0:
            want = cur.slerp(want, amount) if hasattr(cur, "slerp") else (cur.lerp(want, amount)).normalized()
        # armature-space matrix: the rest orientation turned so the bone points along `want`, at its current head
        R0 = bone.matrix_local.to_3x3()
        q = rest_dir.rotation_difference(want)
        st = spec.get("stretch", 1.0)
        st = 1.0 + (st - 1.0) * amount
        M = (q.to_matrix() @ R0).to_4x4()
        M.translation = pb.head.copy()
        prev = pb.rotation_euler.copy()
        pb.matrix = M
        # keep euler angles continuous (no sudden spin the long way round between keys)
        pb.rotation_euler = pb.rotation_euler.to_matrix().to_euler("XYZ", prev)
        pb.scale = (1.0 / math.sqrt(st), st, 1.0 / math.sqrt(st)) if abs(st - 1) > 1e-3 else (1, 1, 1)
        bpy.context.view_layer.update()


def reset(rig):
    for pb in rig.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
        pb.rotation_quaternion = (1, 0, 0, 0)
    bpy.context.view_layer.update()
