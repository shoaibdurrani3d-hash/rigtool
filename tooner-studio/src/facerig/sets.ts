// Starter face sets, written with the same naming scheme as your own SVGs
// (so they are also examples). Units: head centre 0,0, radius 100.
export interface StarterSet { id: string; name: string; note: string; svg: string; sphere: { on: boolean; flat: number }; defaults?: Record<string, number> }

const CLASSIC = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-130 -130 260 260">
  <g id="head"><circle r="100" fill="#ffd23f" stroke="#3b2a14" stroke-width="5"/></g>
  <g id="eye_L">
    <ellipse id="eye_L--white" cx="-31" cy="-20" rx="21" ry="27" fill="#ffffff" stroke="#3b2a14" stroke-width="4"/>
    <circle id="eye_L--pupil" cx="-28" cy="-14" r="9.5" fill="#2b1a0e"/>
    <circle id="eye_L--shine" cx="-24.5" cy="-18.5" r="3.2" fill="#ffffff"/>
  </g>
  <path id="brow_L" d="M-54 -60 C-44 -70 -26 -72 -12 -63" fill="none" stroke="#3b2a14" stroke-width="7" stroke-linecap="round"/>
  <g id="mouth">
    <path id="mouth--inner" d="M-36 30 C-24 37 -12 40 0 40 C12 40 24 37 36 30 C24 37 12 40 0 40 C-12 40 -24 37 -36 30 Z" fill="#7a1f2b" stroke="#3b2a14" stroke-width="4.5" stroke-linejoin="round"/>
    <path id="mouth--teeth_top" d="M-30 26 L30 26 L30 44 C10 47 -10 47 -30 44 Z" fill="#ffffff"/>
    <path id="mouth--tongue" d="M-20 44 C-20 30 20 30 20 44 Z" fill="#ff7b8a"/>
  </g>
</svg>`;

const BIG_EYES = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-130 -130 260 260">
  <ellipse id="ear_L" cx="-99" cy="8" rx="13" ry="19" fill="#f8d8bd" stroke="#5a3a2a" stroke-width="4"/>
  <g id="head"><path d="M0 -100 C58 -100 98 -60 98 -2 C98 62 56 102 0 102 C-56 102 -98 62 -98 -2 C-98 -60 -58 -100 0 -100 Z" fill="#f8d8bd" stroke="#5a3a2a" stroke-width="4"/></g>
  <ellipse id="cheek_L" cx="-56" cy="30" rx="13" ry="7.5" fill="#ff98aa" opacity="0.55"/>
  <g id="eye_L">
    <ellipse id="eye_L--white" cx="-33" cy="-10" rx="23" ry="27" fill="#ffffff" stroke="#5a3a2a" stroke-width="3.5"/>
    <circle id="eye_L--pupil" cx="-30" cy="-5" r="13" fill="#6b3f22"/>
    <circle id="eye_L--shine" cx="-25" cy="-11" r="4.5" fill="#ffffff"/>
    <path id="eye_L--lash" d="M-54 -22 L-61 -29 M-50 -30 L-55 -38" fill="none" stroke="#5a3a2a" stroke-width="3" stroke-linecap="round"/>
  </g>
  <path id="brow_L" d="M-56 -50 C-46 -62 -24 -64 -11 -54 C-24 -57 -44 -55 -54 -46 Z" fill="#6b3f22" stroke="#6b3f22" stroke-width="2" stroke-linejoin="round"/>
  <path id="nose" d="M-3 12 C4 17 4 23 -3 26" fill="none" stroke="#5a3a2a" stroke-width="3" stroke-linecap="round"/>
  <g id="mouth">
    <path id="mouth--inner" d="M-26 44 C-16 50 -8 52 0 52 C8 52 16 50 26 44 C16 50 8 52 0 52 C-8 52 -16 50 -26 44 Z" fill="#8c2a35" stroke="#5a3a2a" stroke-width="3.5" stroke-linejoin="round"/>
    <path id="mouth--teeth_top" d="M-22 40 L22 40 L22 56 C8 58 -8 58 -22 56 Z" fill="#ffffff"/>
    <path id="mouth--tongue" d="M-15 57 C-15 46 15 46 15 57 Z" fill="#ff7f8f"/>
  </g>
</svg>`;

const MINIMAL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-130 -130 260 260">
  <g id="head"><circle r="100" fill="#fff6ec" stroke="#1d1d1d" stroke-width="3.5"/></g>
  <ellipse id="cheek_L" cx="-48" cy="22" rx="12" ry="7" fill="#ffb3c1" opacity="0.8"/>
  <ellipse id="eye_L" cx="-28" cy="0" rx="6" ry="9" fill="#1d1d1d"/>
  <path id="brow_L" d="M-40 -26 C-34 -31 -26 -32 -19 -28" fill="none" stroke="#1d1d1d" stroke-width="4" stroke-linecap="round"/>
  <path id="mouth--line" d="M-12 24 C-6 30 6 30 12 24" fill="none" stroke="#1d1d1d" stroke-width="4" stroke-linecap="round"/>
</svg>`;

export const STARTER_SETS: StarterSet[] = [
  { id: "classic", name: "Classic Cartoon", note: "Big round eyes, teeth and tongue", svg: CLASSIC, sphere: { on: true, flat: 0.75 } },
  { id: "bigeyes", name: "Big Eyes with Lids", note: "Coloured irises, lashes, nose, ears, cheeks", svg: BIG_EYES, sphere: { on: true, flat: 1 } },
  { id: "minimal", name: "Minimal / Kawaii", note: "Dot eyes, line brows, line mouth", svg: MINIMAL, sphere: { on: true, flat: 0.5 } }
];

// a template to draw your own (Illustrator / Inkscape): names are the group / layer names
export const TEMPLATE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-130 -130 260 260">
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
${CLASSIC.replace(/^<svg[^>]*>\n/, "").replace(/<\/svg>$/, "")}
  <path id="mouth--inner__smile" style="display:none" d="M-38 22 C-24 36 -12 40 0 40 C12 40 24 36 38 22 C24 36 12 40 0 40 C-12 40 -24 36 -38 22 Z" fill="#7a1f2b" stroke="#3b2a14" stroke-width="4.5"/>
</svg>`;
