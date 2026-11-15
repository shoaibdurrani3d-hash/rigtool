# Tooner: moods — one click puts an emotion on a face: a liquid fill (moodfill), emotion symbols (symbols), and the
# face's own expression / pack drawings, all keyed from a frame for a length. Each piece stays a normal object with
# normal keys, so a mood is a starting point you then edit.
import bpy

from . import moodfill as MF, symbols as SY

MOODS = {   # fill preset (or None), [(symbol, animation or None = its multipart default, delay)], eyes, mouth, expression
    "Furious": ("Rage", [("anger_vein", None, 0), ("steam", None, 6)], 12, 40, "rage"),
    "Annoyed": (None, [("cross_vein", None, 0)], 12, 3, "angry"),
    "Sad": ("Gloom", [("tears", None, 4)], 31, 25, "sad"),
    "Gloomy": ("Gloom", [("gloom_lines", None, 0), ("rain_cloud", None, 8)], 4, 25, "sad"),
    "In love": ("Love", [("hearts", None, 0)], 35, 21, "happy"),
    "Embarrassed": ("Embarrassed", [("blush", None, 0), ("sweat_drop", None, 6)], 4, 28, "shame"),
    "Shocked": (None, [("shock_lines", None, 0), ("exclaim", None, 3)], 4, 37, "shocked"),
    "Confused": (None, [("question", None, 0), ("spiral", "spin", 4)], 4, 28, "confused"),
    "Dizzy": (None, [("dizzy_stars", None, 0)], 6, 43, "drunk"),
    "Sleepy": (None, [("zzz", None, 0)], 15, 36, "tired"),
    "Idea!": (None, [("lightbulb", None, 0), ("sparkles", None, 6)], 35, 21, "happy"),
    "Nervous": (None, [("sweat_drops", None, 0), ("emphasis", None, 4)], 4, 28, "nervous"),
    "Sick": ("Sick", [("slime_drips", None, 6)], 6, 43, "disgusted"),
    "Frozen": ("Freeze", [("sparkles", None, 4)], 4, 37, "shocked"),
    "Electric": ("Electric", [("bolts", None, 0)], 12, 40, "angry"),
    "On fire": ("Rage", [("fire", None, 0), ("burst", None, 10)], 12, 40, "angry"),
    "Joy": ("Joy", [("music_notes", None, 4), ("sparkles", None, 0)], 35, 21, "happy"),
    "Angel": (None, [("halo", None, 0), ("sparkles", None, 6)], 35, 21, "happy"),
    "Heartbroken": ("Gloom", [("heart_broken", None, 0), ("tears", None, 8)], 31, 25, "sad"),
    "Frustrated": ("Rage", [("scribble", None, 0), ("anger_vein", None, 6)], 12, 40, "angry"),
}


def mood_objects(face):
    return [o for o in face.children if o.get("tooner_mood") or o.get("tooner_symbol")]


def clear_mood(face):
    for o in mood_objects(face):
        bpy.data.objects.remove(o)


def apply_mood(face, name, start, length=48, ramp=10, behavior=None, keep=False, multipart=True):
    """put a mood on a face from `start` for `length` frames (the fill rises over `ramp` and drains at the end)"""
    from . import facekit as F, packs as K
    fill_p, syms, eyes, mouth, expr = MOODS[name]
    if not keep:
        clear_mood(face)
    made = []
    if fill_p:
        vals, cols, parts = MF.PRESETS[fill_p]
        ob = MF.add_fill(face, "mood_" + name.replace(" ", "_").replace("!", ""), parts, 26)
        MF.apply_preset(ob, fill_p)
        ob["level"] = 0.0
        MF.fill(ob, start, ramp, 0.8, behavior or {"style": "snappy", "amount": 0.35})
        MF.fill(ob, start + length - ramp, ramp, 0.0, {"style": "smooth"})
        made.append(ob)
    for sym, anim, delay in syms:
        if sym not in SY.list_symbols():
            continue
        ob = SY.build(face, sym)
        meta = SY.SYMBOLS.get(sym)
        a = anim or (meta[3] if (meta and multipart) else (meta[2] if meta else "pop"))
        SY.animate(ob, a, start + delay, max(12, length - delay))
        made.append(ob)
    if face.get("pack_eyes") and eyes is not None:
        K.switch(face, "eyes", eyes, start, 3, {"style": "snappy", "amount": 0.4})
    if face.get("pack_mouth") and mouth is not None:
        K.switch(face, "mouth", mouth, start, 3, {"style": "snappy", "amount": 0.4})
    if not face.get("pack_eyes") and expr in F.EXPRESSIONS:
        F.set_expression(face, expr, 1.0, start, behavior or {"style": "snappy", "amount": 0.4})
    face["mood"] = name
    return made
