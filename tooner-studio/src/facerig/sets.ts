// Starter face sets, written with the same naming scheme as your own SVGs
// (so they are also examples). Units: head centre 0,0, radius 100.
import { bigEyes, boldInk, minimal, toonClassic } from "./art";
export interface StarterSet { id: string; name: string; note: string; svg: string; sphere: { on: boolean; flat: number }; defaults?: Record<string, number> }

export const STARTER_SETS: StarterSet[] = [
  { id: "classic", name: "Toon Classic", note: "Egg eyes, brush brows, teeth and tongue", svg: toonClassic(), sphere: { on: true, flat: 0.7 } },
  { id: "bigeyes", name: "Big Eyes with Lids", note: "Irises, lashes, nose, ears, cheeks", svg: bigEyes(), sphere: { on: true, flat: 0.85 } },
  { id: "boldink", name: "Bold Ink", note: "Hand-inked curled brows, big mouth, chin line", svg: boldInk(), sphere: { on: true, flat: 0.6 } },
  { id: "minimal", name: "Minimal / Kawaii", note: "Dot eyes, small brows, line mouth", svg: minimal(), sphere: { on: true, flat: 0.5 } }
];

// a template to draw your own (Illustrator / Inkscape): names are the group / layer names
const TEMPLATE_RAW = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-130 -130 260 260">
  <!--
    Tooner Studio face template. Name your groups / layers like this (Illustrator:
    the layer name; Inkscape: the label or id). Every part is optional.

      head        the face shape (sets the size: everything is scaled to it)
      eye_L       an eye (draw one: the other side is mirrored, or draw eye_R too)
        eye_L--white   the eye white (pupils and lids are kept inside it)
        eye_L--pupil   iris / pupil (moves with Look X / Y, scales with Pupil size)
        eye_L--shine   highlight (moves with the pupil)
        eye_L--lid_top optional lid drawing; give it a key eye_L--lid_top__blink
        eye_L--lash    lashes (outside the white)
      brow_L      eyebrow (Raise / Inner / Outer bend it automatically)
      nose  ear_L  cheek_L  hair_front  hair_back  acc_glasses  acc_hat
      mouth
        mouth--inner        the mouth opening (draw it closed: it drops open)
        mouth--teeth_top / mouth--teeth_bottom / mouth--tongue (kept inside)
        mouth--line         a mouth that is just a line also opens

    Shape keys (optional): the same drawing in another shape, named with __key:
      mouth--inner__smile   mouth--inner__open   mouth--inner__narrow
      eye_L--white__wide    brow_L__angry   brow_L__sad   brow_L__raise
    Keys are blended by the controls of the same name; without keys the face
    moves on its own (procedural lids, jaw, smile, brows).
  -->
${toonClassic().replace(/^<svg[^>]*>\n/, "").replace(/\n<\/svg>$/, "")}
  <path id="mouth--inner__smile" style="display:none" d="M-38 22 C-24 36 -12 40 0 40 C12 40 24 36 38 22 C24 36 12 40 0 40 C-12 40 -24 36 -38 22 Z" fill="#7a1f2b" stroke="#3b2a14" stroke-width="4.5"/>
</svg>`;

// XML forbids "--" inside comments (Illustrator / Photoshop refuse the file): write "- -" there
export const TEMPLATE_SVG = `<?xml version="1.0" encoding="UTF-8"?>\n` + TEMPLATE_RAW.replace(/<!--([\s\S]*?)-->/g, (_m, b: string) => "<!--" + b.replace(/--/g, "- -") + "-->");
