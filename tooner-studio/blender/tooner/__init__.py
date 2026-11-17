# Tooner for Blender: 2D cut-out characters in 3D, the Tooner way.
# Stage 17B / 14C: objects in hand (pick, hold, throw + catch, pass, drop, put), your own bones (any animal: chains,
# templates, swim / wave), liquid fill 2.0 (gradient bands, edge shape, shine, lights, picture particles).
# Stage 14B: a Grease Pencil face kit (every face part, 35 expressions + yours with real morphing, lip sync,
# on-screen joysticks / sliders, crisp / soft / rough lines). Stage 14A: characters from SVG with an auto rig and the limb style system (normal / soft / rubber hose / elastic),
# a pose library and animation presets that work on any character, saved as plain JSON you can edit and share, and
# in-betweens with breaks (holds), anticipation, overlap and snappy / elastic / bounce behaviour per body part.
bl_info = {
    "name": "Tooner",
    "author": "Tooner Studio",
    "version": (0, 23, 1),
    "blender": (4, 2, 0),
    "location": "3D View > Sidebar (N) > Tooner; File > Import > Tooner character (.svg)",
    "description": "Drawn characters with rubber-hose-to-elastic limbs, pose and animation libraries, in-between behaviours",
    "category": "Animation",
}

if "bpy" in locals():
    import importlib
    from . import svgimport, rig, poses, inbetween, ui, compat, facekit, gpwave, packs, thumbs, life, gpchar, moodfill, symbols, moods, ui_face, ui_mood, hold, ikfk, layers, quadparts, fx, turn, maskmedia, endpieces, toonlight, atmos, ui_light
    for m in (compat, fx, turn, maskmedia, endpieces, toonlight, atmos, ikfk, layers, quadparts, svgimport, rig, poses, inbetween, facekit, gpwave, packs, thumbs, life, gpchar, moodfill, symbols, moods, hold, ui, ui_face, ui_mood, ui_light):
        importlib.reload(m)
else:
    import bpy
    from . import compat, svgimport, rig, poses, inbetween, ui, facekit, gpwave, packs, thumbs, life, gpchar, moodfill, symbols, moods, ui_face, ui_mood, hold, ikfk, layers, quadparts, fx, turn, maskmedia, endpieces, toonlight, atmos, ui_light


def register():
    fx.register()
    ui.register()
    ui_face.register()
    ui_mood.register()
    ui_light.register()


def unregister():
    ui_light.unregister()
    ui_mood.unregister()
    ui_face.unregister()
    ui.unregister()
    fx.unregister()
