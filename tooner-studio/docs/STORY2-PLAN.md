# Story 2.0: plan

A story script that directs the whole video: cast, camera, light, environment, every character's start →
behaviour → end, mixed expressions, gaze, objects in hands, collisions and physics, effects, sound and
transitions. Readable by people, easy to parse, and the way Claude builds videos without touching the scene.

## 1. Principles

- **Script → project, nothing hidden.** The script compiles into ordinary layers, clips and keys, so everything
  can be opened and edited by hand afterwards. Every generated key remembers the script line it came from.
- **Deterministic.** Physics, crowds and reactions are simulated once at build time and baked to keys. The same
  script always gives the same video, and scrubbing is exact.
- **Defaults cascade.** Global → previous shot → this shot. A missing block means "keep what was there", so a
  quick shot can be one line and a complex one can specify everything.
- **Backward compatible.** Today's scripts (SHOT line + NARRATOR + {cues}) keep working; `STORY: 2` turns on
  the block format. Both can be mixed: block shots with inline word cues.
- **Errors you can act on.** Line numbers, "did you mean …", timing overlaps, unreachable objects, and a
  dry-run report before anything is built.

## 2. The format

Indented blocks (two spaces), `key: value`, lists with `-`, comments with `#`. Units: `s` or `f` (frames),
`m` (world metres; `UNITS: 1m = 180px`), `°`, `mm`, `%`.

### Global

```
STORY: 2
TITLE: The Lost Ticket
SIZE: 1920x1080
FPS: 30
DURATION: auto
UNITS: 1m = 180px
STYLE: cinematic, soft lighting, bouncy motion       # defaults: camera grammar, light preset, easing
CAPTIONS: karaoke
AUDIO: voice.mp3                                    # or per-character DIALOGUE audio, see 2.8
MUSIC: theme.mp3 | volume: 0.3 | duck: dialogue
USE: cast.txt                                       # share a cast / sets / defines between stories

CAST:
  Bob = man (kit: casual, life: on)
  Ann = character/ann.svg (kit kiwi)
  Ticket = prop (ticket.svg) | size: 0.12m | grip: pinch
  Car = vehicle (car.svg) | size: 3.8m | mass: 1200
  Fire = effect (fire) | size: 0.8m
  Ball = prop (ball.png) | size: 0.22m | body: sphere | bounce: 0.6

SET park = sky: sky.jpg 4000 | hills: far.png 1500 | deck: platform.png 60
MARK fire = (0, 0, 0)                               # named places
MARK bbq = right_of fire 3.5m

DEFINE sad_look = expression: sad 70, tired 30 | posture: slump 0.6 | gaze: down
```

### Shot

```
SHOT 3: two-shot concern
DURATION: 5.0s            # or "auto" = its dialogue + 0.4s
SET: park                 # ENVIRONMENT shorthand

CAMERA:
  preset: two-shot
  targets: Bob, Ann
  movement: orbit-left 25° | speed: slow | ease: in-out
  path: from bottom-right 1.2          # the 9.5 camera paths
  height: eye-level
  angle: slight-low
  lens: 50mm
  focus: Ann | f: 2.8
  shake: on impact

LIGHTING:
  preset: afternoon
  key: soft_sun | intensity: 0.8 | direction: 45° left-front | color: warm
  fill: ambient_sky | intensity: 0.35
  rim: subtle | direction: behind
  practical: Fire | flicker: true      # a light that sits on an object

ENVIRONMENT:
  location: park
  time_of_day: afternoon               # sets light preset, sky tint
  ground: wood                         # footstep dust / sounds, friction for physics
  weather: none | wind: 0.2

CHARACTERS:
  Bob:
    start:
      position: left_of Ann 1.4m       # or (x, y, z), left_of_frame, center, relative_to Fire (-1.8, 0, 1.2), on Bench
      facing: Ann                      # camera, left, 30° right, toward Fire, away
      pose: standing_relaxed
      expression: concerned 70, sad 30
    behavior:
      - 0.0-1.5s: scratch_head (right hand) + gaze Ann
      - 1.5-5.0s: talk + lean_forward 0.3 + sway
      - at 2.4s: expression -> worried 60, sad 40 over 0.4s (overshoot)
    end:
      facing: Ann
      expression: concerned
    dialogue: "Wait, the roller coaster ticket? That is terrible news."

  Ann:
    use: sad_look
    start: { position: right_of_frame, facing: Bob, pose: standing }
    behavior:
      - 0.0-5.0s: idle + look_down every 1.5s

PROPS:
  Ticket: { position: on ground near Ann 0.5m }

EVENTS:
  - at 1.8s: Ann picks Ticket (right hand)
  - at 3.0s: Ann gives Ticket to Bob
  - at 3.4s: Ball hits Bob head from: right | force: light -> Bob: flinch + expression pain 80 0.6s
  - when Ann looks_at Bob: Bob smiles 0.8s            # reactive rule

EFFECTS:
  - Fire: particles fire_embers | continuous
  - at 3.4s: sparks at Bob head | burst
  - post: vignette 0.3 + warm_grade

TRANSITIONS:
  in: whip 0.3
  out: dissolve 0.4
```

### Behaviour lines

`start-end: action [args] (+ modifier) (+ modifier)` or `at T: event`.

- **Actions**: any library animation or pose (fuzzy names), plus built-ins: `idle`, `talk`, `walk to X`,
  `run to X`, `turn to X`, `sit on X`, `stand up`, `pick X`, `drop X`, `throw X at Y`, `give X to Y`,
  `point at X`, `wave`, `flinch`, `fall`, `get_up`.
- **Modifiers** (layered on top): `sway`, `breathe`, `lean_forward 0.3`, `posture: slump 0.5`,
  `gaze X` (eyes), `head_turn 35° right over 0.8s`, `look_at X (eyes|head|body)`, `hold X`,
  `smile`, `blink`, `shake`.
- **Locomotion**: `walk from A to B | style: casual | speed: normal | path: curve | arrive_pose: stand`.
  Feet plant, the body turns into the path, and the arrival settles into the pose.

### Expressions as a mix

`expression: sad 20, angry 80` (weights, not one name). Over time:
`expression -> shocked 100 over 0.4s (overshoot)`, `pulse happy 60 0.8s`. Per-feature overrides:
`eyes: shocked`, `mouth: smile 40`, `brows: angry 70`. Emotion can also drive the body (`posture: auto`): sad
slumps, angry tenses, happy lifts, at the strength of the mix.

### Collisions and physics

```
EVENTS:
  - 0.0-2.0s: Car drives along road_path | speed: 40km/h
  - at 1.6s: Car hits Bob
      from: car                       # direction from the hitter's motion, or left / right / front / back / 30°
      force: strong                   # light (flinch) · medium (stumble) · strong (knocked down) · huge (flies)
      Bob: fly + tumble + land back + lie 1.0s + get_up
      Car: brake_stop 0.5s            # or continue · bounce · swerve
      camera: shake 0.4 | slow_motion 0.5x 0.6s
      effects: dust at contact + impact_ring
      sound: thud
```

The reaction is chosen from the force and the side hit (front / back / left / right, high / low), with flight
along the impulse and a bounce and slide on the ground's friction, as a mix of library reactions and a
procedural ragdoll-lite (rubber-hose limbs flail and trail). The car's contact deformation and stop are
animations too.

### Logic (rules)

Cause → effect, in a `RULES:` block (global or per shot). Evaluated at build time in story order, so the result
is baked and repeatable.

```
RULES:
  - when Bob turns_face to Ann: Ann smiles 0.8s
  - when Bob hits Anvil with Hammer:
      Light A: intensity x1.8 over 0.05s, back over 0.4s
      Light B: color orange 0.2s
      effect: sparks at contact | burst 40
      camera: shake 0.2
      sound: clang
  - when Ann near Bob < 1m once: Ann: expression happy 60 over 0.3s
  - when Bob expression angry > 50: Light A: color red 0.5
  - when Ball touches ground: effect dust at contact + sound: bounce
  - when Bob says "ticket": Ann: look_at Bob
  - every 2s while Fire: effect embers burst 6
```

- **Triggers**: `turns_face to X`, `looks_at X`, `hits X (with Y)`, `touches X`, `near X < d`, `enters zone Z`,
  `expression NAME > v`, `says "word"`, `starts / ends ACTION`, `picks / drops X`, `at T`, `every T (while …)`.
- **Conditions**: `and / or / not`, `once`, `cooldown 1s`, `delay 0.2s`, variables (`set tickets = 1`,
  `if tickets > 0`).
- **Actions**: anything a behaviour line or event can do (actions, expressions, gaze), plus lights (intensity,
  colour, on / off, flicker), effects (bursts at the contact point or a body part), camera (shake, focus, cut,
  slow motion), sound and variables.
- The report lists every rule that fired, when and why; the world map marks them on the timeline.

### World map (3D preview)

A small panel that shows the scene like a game map, following the playhead:

- Top view (or orbit as a small 3D view) of the ground grid, set layers as planes, characters as capsules with
  facing arrows and gaze lines, objects with their collider shapes, held objects linked to the hand.
- Lights: position, direction rays or cones, colour and intensity; practical lights on their objects.
- Camera: frustum, focus point, path, and where the next shot's camera will be.
- Motion: walk paths, thrown arcs, vehicle routes, with past and future ghost positions.
- Events: collisions flash at their contact point with the impulse arrow; rule firings show as markers.
- Click anything to select it in the scene; drag to move it (writes back to the project).

## 3. Systems to build (engine)

1. **Story 2.0 parser + compiler.** Block grammar, cascading defaults, DEFINE / USE, units, named places and
   relative positions, validation with suggestions, dry-run report, source-line tags on generated keys.
2. **World and placement.** World metres → pixels, ground plane, marks, `left_of / behind / on / near`
   solving, facing toward targets, multi-character spacing so people don't overlap, auto-framing for
   several targets.
3. **Behaviour engine.** Per-character layered tracks: base (pose / animation / locomotion), upper body
   (gesture), posture, face (expression mix), gaze / head, hands (IK targets, held objects). Start and end
   states are honoured; gaps are filled with idle plus life. Locomotion along paths with foot planting.
4. **Expression mixer.** The face kit blends N expressions by weight, per feature, with keyed weight curves
   and the 9.5 wobble on big changes. Optional posture from emotion. Lip sync on top.
5. **Gaze and head.** `look_at` with eyes → head → body chain, limits and speed, plus micro-saccades and blink
   on big gaze shifts.
6. **Objects (one system).** Images, SVG sprites (sheets), 3D objects (glTF/OBJ, rendered and lit), particle
   emitters and lights, all as objects with size in metres, a collider and grip points. Attach to body parts
   (hand R/L, both hands, head, back, hip…), with pick / drop / throw / give, IK reach and a parent switch at
   the contact frame.
7. **Physics (baked).** A small deterministic 2.5D solver: rigid bodies (box / sphere / capsule), gravity,
   bounce, friction, character capsules, triggers. Thrown objects arc and bounce; vehicles follow paths and
   brake. Results bake to keys.
8. **Reactions.** A hit table (force × side × height → reaction), directional fly / fall / land / get-up,
   ragdoll-lite for loose limbs, a hit-stop or slow-motion option, auto camera shake, impact effects and
   sound.
9. **Effects and post.** Emitters attached to objects or body parts, timed bursts from events (spark on touch,
   dust on landing, smoke puff), screen effects (shake, flash, speed lines, hit frame), post (vignette,
   grade, bloom, film grain).
10. **Lighting 2.** Several lights per scene (key, fill, rim, practicals on objects, e.g. fire flicker),
    time-of-day presets, per-shot lighting with smooth or hard changes at cuts. Builds on the 9.6
    per-part exclusion.
11. **Camera grammar.** Presets and moves (dolly, truck, crane, orbit by degrees, follow or track a character,
    handheld, whip), 9.5 paths with blend-in, focus pulls between characters, shake from events, slow motion.
12. **Audio.** Dialogue per character (your recordings; optional free local text-to-speech such as Piper, if
    you want it), auto lip sync per speaker, auto sound effects from events (footsteps by ground, impacts),
    music that ducks under dialogue.
13. **Logic (rules).** Triggers from gaze, facing, contact, distance, zones, expressions, dialogue words,
    actions and time; conditions, once / cooldown / delay, variables; actions on characters, lights, effects,
    camera, sound. Baked at build time.
14. **World map.** The 3D preview panel above (positions, lights, camera, paths, collisions, rule markers).
15. **Rules (reactive), old note.** `when X looks_at Y / gets near Y / is hit / says a line: Z does …`, evaluated at
    build time in story order (deterministic).

## 4. Story tools (app)

- **Storyboard view**: a strip of shot cards (thumbnail, line, camera, duration). Reorder by drag; jump to a
  shot; rebuild one shot without touching the others (edits made by hand on other shots are kept).
- **Script editor**: syntax colours, autocomplete from the library (actions, poses, expressions, props, marks),
  inline errors, hover to see what a line built, and "show in timeline".
- **Draft from narration**: paste a voice-over and get shots, framing, expressions and actions proposed from
  the words and the audio's beats, ready to edit.
- **Shot styles and templates**: one-pick camera, light and transition recipes; reusable multi-shot sequences
  with the cast swapped.
- **Beat markers** from the audio's stresses and pauses (cut and expression suggestions).
- **Animatic mode** (fast, rough) and full render; a **shot list export** (PDF / image grid with notes).
- **Continuity checks**: side flips across cuts, props that vanish, a character in two places, unreachable
  grabs.

## 5. How Claude drives it

- The script is the interface: Claude writes it, then the CLI builds and renders it.
- `--library` lists every action, pose, expression, prop, effect and preset, so scripts use real names.
- `--report` gives a JSON of what was built, warnings and per-shot timings.
- `--contact` renders a contact sheet per shot (key moments) for review before the full render.
- `--shot N` rebuilds or renders a single shot for quick iteration.

## 6. Phases

| Phase | Builds | You can then |
|---|---|---|
| **10A** Story 2.0 core + world map | parser and compiler, cascading defaults, DEFINE/USE, marks and relative positions, per-shot CAMERA / LIGHTING / ENVIRONMENT / TRANSITIONS, several lights, start states and simple behaviour lines, report, CLI `--library --report --contact --shot`, **world map panel** | write the block format; check every placement on the map |
| **10B** Behaviour + logic | layered character tracks, start → behaviour → end, locomotion along paths, facing and turn-to, gaze / head chain, **expression mixer** (weights, curves, per feature), posture from emotion, **rules engine** (facing / gaze / expression / dialogue / time triggers → character, light, effect, camera actions) | multi-character shots with individual timelines and cause → effect |
| **10C** Objects and hands | one object system (image, SVG sprite, glTF 3D, particles, light), body-part attachments, pick / drop / give / throw with IK reach, grip points | characters handle props, hand them over |
| **10D** Physics and reactions | contact / hit triggers for the rules, baked rigid-body solver, colliders, vehicles on paths, hit table with directional fly / fall / get-up, ragdoll-lite, hit-stop / slow-motion, auto shake / effects / sound | "Car hits Bob": he flies the right way, the car brakes |
| **10E** Effects, light and post | event-driven emitters, screen effects, post grade / vignette / bloom, practical lights and flicker, time of day | campfire nights, impacts that feel heavy |
| **10F** Audio and dialogue | per-character dialogue and lip sync, auto sound effects, music ducking, optional local text-to-speech | dialogue scenes with several voices |
| **10G** Story tools | storyboard view, script editor with autocomplete, draft from narration, styles / templates, beat markers, animatic, shot list export, continuity checks, reactive rules | plan and iterate whole videos quickly |

Each phase ships like the others (tests, end-to-end tests, README, version, Windows build) and adds an example
story that uses its features, rendered as proof.
