# Shot 01 · "…upside down, and it cost him everything."

A 9:16 vertical shot, 1080 × 1920, 30 fps, about 5.5 s, in the style of the reference video
(2:30–2:36 there): a 2D cartoon character standing in a bright 3D-looking theme park.

## Shot plan (timed to your narration, 5.1 s)

| Time | Narration | Picture |
|---|---|---|
| 0.0 – 3.2 s | "He became the first man ever to go upside down…" | Medium-wide, eye level. Rusty on the wooden platform, hand on hip, proud. The coaster track curves up behind him; a red cart hangs upside down at the top. Slow push-in. |
| 3.2 – 3.7 s | "and" | Fast punch-in to a close-up; Rusty lifts the closed wallet to his chest. |
| 3.7 – 4.2 s | "it cost him" | Close-up, big grin; the wallet opens (empty, a little dust puffs out). |
| 4.2 – 5.0 s | "everything." | The grin drops to a flat, unimpressed face. |
| 5.0 – 5.5 s | — | Hold, then a quick dissolve (8 frames) to the next shot. |

Lighting: bright noon (sun high, upper left), saturated sky, cool shadow side and a light rim on
the characters. Captions: one word at a time, bold white with a black outline, low centre.

## How to make the images

- Use **`design/character-sheet.png`** as the image / character reference in your generator
  (image-to-image or "character reference"), together with the prompts below.
- Generate **as large as possible**: at least 2048 px on the long side, ideally 2160 × 3840 for the
  backgrounds (the camera pushes in to about 2.5×, so small images go soft). Save as **PNG**.
- **Characters**: plain white background is fine; I cut them out and split the parts.
- **Environment layers**: generate each layer on **solid magenta #FF00FF** (not green: the park
  is green); I key it out. Keep the **same camera height, horizon (at 55 % of the height from the
  top) and sun direction (upper left, shadows to the right)** in every layer.
- Heads must be **blank** (no eyes, no mouth, no nose): the faces, expressions and lip sync are
  made in Tooner Studio.
- No text, no logos, no watermarks, no extra characters.

---

## 1 · Rusty, turnaround (file: `rusty_turnaround.png`)

> Character turnaround sheet of an original cartoon inventor named Rusty, chunky flat 2D vector
> cartoon style, thick uniform dark-brown outlines (#2B1A10), flat solid colours with no gradients,
> no texture and no shading. A big round plain white head that is completely blank: no eyes, no
> mouth, no nose, no ears. Rust-orange baseball cap (#D9542B) with a darker brim (#B5401C), a
> dashed stitched seam, a small brass gear badge and round brass goggles with light-blue lenses
> resting on the front of the cap. Mustard-yellow long-sleeve shirt (#F2B632) with rolled cuffs.
> Denim-blue overalls (#3E6FB0) with a bib pocket holding a yellow pencil, two brass buttons, light
> blue stitching and a small red square patch with cross stitches on the leg. Brown tool belt
> (#7A4A28) with a silver wrench hanging at the left hip. Round white mitten hands. Thin dark-brown
> stick legs and chunky brown boots (#5B3A22). The body is a short bean shape, about 3.3 heads tall.
> Four views in a row, evenly spaced, full body, neutral standing A-pose with the arms slightly away
> from the body: front, three-quarter, side, back. Plain white background, no shadows, no text.

## 2 · Rusty, parts sheet for rigging (file: `rusty_parts.png`)

> Rigging parts sheet for the same cartoon inventor Rusty, front view, identical flat 2D style,
> thick dark-brown outlines, flat colours. Every body part drawn separately with clear empty space
> around it, nothing overlapping, laid out in a grid on a plain white background: the blank round
> white head without the cap (no face at all); the cap with goggles on its own; the torso with the
> overalls, bib, pocket, pencil and tool belt but without arms, legs or head; right upper arm
> sleeve; right forearm sleeve; left upper arm sleeve; left forearm sleeve; two round white mitten
> hands (one open, one closed fist); right leg; left leg; right boot; left boot; the silver wrench.
> No shadows, no labels, no text.

## 3 · Victor (the rival), turnaround (file: `victor_turnaround.png`)

> Character turnaround sheet of an original cartoon rival named Victor, chunky flat 2D vector
> cartoon style matching Rusty: thick uniform dark-brown outlines (#2B1A10), flat solid colours, no
> gradients, no texture. A big slightly tall oval plain white head that is completely blank: no
> eyes, no mouth, no nose. Slicked-back glossy black hair (#1E1E28) with one curl on top and a
> lighter grey-blue shine line. Long tapered plum-purple jacket (#6B2D5C) with darker lapel lines,
> a mustard waistcoat (#E0B04C), white shirt collar, a red bow tie (#D23C3C) and two gold buttons.
> Round white mitten hands, purple sleeves. Thin dark-brown stick legs, pointed black shoes. Taller
> and thinner than Rusty, about 3.5 heads tall, smug upright posture. Four views in a row, evenly
> spaced, full body, neutral standing pose: front, three-quarter, side, back. Plain white
> background, no shadows, no text.

## 4 · Victor, parts sheet (file: `victor_parts.png`)

> Rigging parts sheet for the same cartoon rival Victor, front view, identical flat style: every
> part separate with empty space around it on a plain white background: blank oval white head with
> no face (no hair); the slicked hair piece on its own; the torso with jacket, waistcoat, collar,
> bow tie and buttons but no arms, legs or head; right upper arm; right forearm; left upper arm;
> left forearm; two white mitten hands (open, fist); right leg; left leg; two pointed black shoes.
> No overlaps, no shadows, no text.

---

## 5 · Environment layers for this shot (vertical 9:16, 2160 × 3840 if possible)

Style line to add to every environment prompt:
> stylized 3D theme-park simulation game render, clean simple shapes, saturated colours, bright
> noon sunlight from the upper left with soft shadows falling to the right, soft global
> illumination, crisp details, eye-level camera with the horizon at 55 % of the image height,
> no people, no text, no logos

**5a · Sky (`env_sky.png`)**
> Vertical background plate of a bright saturated daytime sky: deep cobalt blue at the top fading
> to light cyan near the bottom, four or five stylized puffy white cartoon clouds with soft
> blue-grey undersides spread across the upper half, nothing else, no ground, no sun disc, no
> birds. (+ style line)

**5b · Far park (`env_far.png`)**
> Wide distant view of a sunny theme-park landscape at eye level: rolling bright-green grassy
> hills, clusters of round cartoon trees, a small white Ferris wheel and a few colourful striped
> tents and booths far away, a winding red-dirt path, a light haze toward the horizon. Everything
> above the hills and trees is flat solid magenta #FF00FF instead of sky. (+ style line)

**5c · Coaster track with the upside-down cart (`env_coaster.png`)**
> One section of a steel roller-coaster track seen from eye level, slightly from below: a dark
> charcoal lattice support tower on the left, the track rising from the lower left and curving
> over the top toward the upper right like the top of a loop, a red two-seat coaster cart with a
> white stripe, empty, stopped upside down at the very top of the curve. Isolated on flat solid
> magenta #FF00FF, nothing else in the image. (+ style line)

**5d · Foreground platform (`env_platform.png`)**
> The front of a wooden boarding platform seen from a low eye-level camera: warm light-wood planks
> running slightly into the distance with a red painted safety line near the edge, a simple wooden
> railing with square posts along the left side and the back, filling the bottom third of the
> frame. Everything above it is flat solid magenta #FF00FF. (+ style line)

**5e · Optional: the whole scene in one image (`env_full.png`)**
Useful as a colour / layout reference and as a fallback background:
> Vertical 9:16 scene: a wooden boarding platform with a railing in the foreground at the bottom,
> behind it a dark steel roller-coaster track curving up over the top with a red cart hanging
> upside down at the top, beyond that bright-green rolling hills with round trees, a small Ferris
> wheel and colourful booths far away, under a deep-blue sky with puffy white clouds. Leave the
> centre of the platform empty (a character will stand there). (+ style line)

---

## What to send back

`rusty_turnaround.png`, `rusty_parts.png`, `victor_turnaround.png`, `victor_parts.png`,
`env_sky.png`, `env_far.png`, `env_coaster.png`, `env_platform.png` (and `env_full.png` if you
made it). Victor is not in this shot; he is in the next one, so his images can come later.

Already here: `audio/narration.mp3` (your voice, 5.1 s) and the wallet
(`wallet/wallet_animated.svg`, `wallet/wallet-open_13x1.png` for Tooner Studio, and the separate
frames).
