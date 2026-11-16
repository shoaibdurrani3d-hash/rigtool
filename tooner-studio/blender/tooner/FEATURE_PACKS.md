# Making your own face feature packs

A feature pack is a folder of drawing sheets. Each sheet holds one kind of face part, one drawing per grid cell. Tooner
traces every drawing into Grease Pencil shapes. In the Face panel the pack then gets a picture picker and a slider,
and switching between drawings is an animated morph.

## 1. The folder

```
face_packs/
  MyPack/
    eyes.svg        eye pairs, each with its brows (one pair per cell)
    mouth.png       lips / mouths (one per cell)
    brows.svg       optional: brows on their own (use this if your eye sheet has no brows)
    nose.psd        optional: noses
    ears.svg        optional: ear pairs (left + right in one cell)
    hair.png        optional: hair / fringe shapes
    pack.json       optional: grid size, lip-sync mouths (see 4)
```

- **Where:** in Blender's user scripts folder › `tooner_library/face_packs/` (Animations panel › *Open my library
  folder*, then go up one level). The add-on's own packs live in `tooner/library/face_packs/`.
- **File names** say what each sheet is: `eyes`, `mouth`, `brows`, `nose`, `ears`, `hair`. You can use any of
  `.svg .psd .png .jpg .webp .tif .bmp .tga`. Sheets are traced the first time you pick the pack; after that a
  `<part>.json` and a `thumbs_<part>` folder appear next to them. Delete those to re-trace after editing a sheet.
- Or skip the folder and use **Load feature pack** in the Face panel: pick the sheet, say what it is and name the pack.

## 2. The sheet

- **A grid of equal cells**, one drawing per cell, all drawn at the **same scale and the same place in their
  cell**. A drawing that sits higher in its cell sits higher on the face, so keep a common baseline.
- **Grid lines** (thin grey or black lines) are found by themselves. Without lines, leave clear empty gaps between
  cells, or give the rows × columns (in the Load dialog or `pack.json`).
- **Background:** plain white or transparent.
- **Ink:** dark lines and fills (black or near black). Everything dark becomes ink. Holes stay holes: a ring eye, the
  shine in a pupil.
- **Colour:** clearly coloured parts (blue tears, pink blush, a red tongue) are kept as separate colour shapes, each
  with its own colour. Pale colours close to white get lost, so use saturated ones.
- **Eyes:** draw both eyes (and their brows) in one cell, the character's right eye on the left of the picture. Keep the
  pair centred in the cell. The eye is the biggest round part on each side; brows are long, thin and above it. Tooner
  uses that to make blink (only the eyes close) and look (only the pupils move).
- **Ears:** one pair per cell, left and right. **Nose / mouth / hair:** one shape per cell, centred.
- **Size:** about 200–300 px per cell for images; any size for SVG. Clean edges trace best, so avoid heavy JPEG
  blur and very thin hairlines (under about 3 px).
- **Order:** drawings are numbered row by row (left to right, top to bottom). That is the order on the slider, so put
  the shapes you switch between most often next to each other.

A starter sheet is in `face_packs/_template/eyes.svg` (3 × 3 grid with example cells). Copy the folder, rename it
(without the leading `_`), draw over it.

## 3. What each drawing becomes

Every drawing is split into parts, and every drawing in the pack gets the **same set of parts** (left eye, right
eye, brows, holes, colour parts…), each re-sampled to the same number of points. That is what lets any drawing morph
into any other one. A part that one drawing doesn't have (a tear, a third shape) shrinks to a point inside a nearby
part and grows out of it.

## 4. pack.json (optional)

```json
{
  "eyes":  {"rows": 5, "cols": 9},
  "mouth": {"rows": 5, "cols": 9},
  "visemes": {"rest": 32, "MBP": 31, "A": 2, "O": 4, "U": 11, "E": 1, "FV": 16, "L": 9}
}
```

- `rows` / `cols`: the grid, when it can't be found by itself (0 = find it).
- `visemes`: which mouth drawing (counting from 0) to use for each lip-sync sound. Without it Tooner picks mouths
  by their size and shape.

## 5. Using it

Face panel › **Feature pack style**: pick your pack for Eyes, Lips, Brows, Nose, Ears or Hair. Each one gets:

- a **picture picker** and a **slider**. Each change is keyed as an animated morph over *Frames*, in the *Change*
  style (snappy, smooth, elastic, bounce, linear or cut).
- **Morph A → B** between any two drawings (keyable).
- **X / Y / Size / Turn** to place it, with a key button.
- on eyes, **Blink L / R** and **Look X / Y**: the on-screen blink sliders and look ball drive them too.
- **Line shape** (smooth ↔ wavy) works on pack shapes, and **Face parts** shows or hides any of them.

Share a pack by zipping its folder. Whoever unzips it into their `face_packs` folder sees it in the style lists.

## 6. Lip-sync mouth sheets (PSD / SVG / image)
Tooner Face › **Lip sync › Load mouth sheet** turns a sheet of mouths into the face's lips: a morphing slider, the
on-screen lips bar, and the sound buttons (rest, A, E, O, U, MBP, FV, L).

**Make a template:** the small "new file" button next to *Load mouth sheet* writes `lipsync_template.psd` to your
library's `templates` folder: a grid of equal cells, a "grid (keep)" layer, and one empty layer per sound.

Rules that keep the drawings from being cut or mixed up:
- **One mouth per cell**, every cell **the same size** (256–512 px is plenty; any sheet size works). Keep the grid
  lines (or leave clear empty gaps between cells) so the cells are found.
- Draw each mouth **centred in its cell with a margin of about 15 %** on every side — nothing touching the cell edge
  (that is what gets clipped).
- Keep the mouth **in the same place and at the same scale** in every cell: the drawings morph into each other, so a
  mouth drawn higher or smaller in one cell will jump.
- **Names = sounds.** PSD layers (or SVG `<g id="…">` groups) named after the sound are matched to the buttons by
  name, any case, with or without a prefix: `A`, `mouth_A`, `A_ai` … Accepted names:
  `rest` (closed / neutral / X), `A` (AI), `E` (EE, I, and C D G K N S T X Y Z if you have no separate one), `O`,
  `U` (OO, W, Q, WQ), `MBP` (M, B, P), `FV` (F, V), `L` (TH, D, T, N).
- One drawing per layer (all its parts on that layer: lips, teeth, tongue). Flat colours and clean outlines trace best.
- An unnamed sheet still works: sounds are then guessed from the shapes, and you can give any sound the mouth you
  pick with the slider (*Pick a mouth with the slider, then give it to a sound*).

## 7. Hands and feet sheets
Tooner Rig › Hands & feet › **Load hands / feet sheet** turns a sheet into swappable hand or foot drawings for the
wrists / ankles (same slider and morphing as the eyes and lips).
- One drawing per cell, all cells the same size, a margin all round (nothing touching the cell edge).
- **Hands**: the wrist at the **top middle** of each cell, fingers pointing down, thumb to the right (that is the
  left hand; the right one is mirrored for you).
- **Feet**: the ankle at the **left middle** of each cell, toes pointing right, the sole at the bottom.
- Optional `pack.json` next to `hands.svg` / `feet.svg` in a pack folder: `{"hands": {"rows": 4, "cols": 4,
  "anchor": [0.5, 0.18], "names": ["Relaxed", "Fist", …]}}` — anchor = where the wrist / ankle is in a cell
  (fractions of its width and height), names label the buttons.
