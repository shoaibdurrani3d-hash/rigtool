// B1 demo: a small front-view character as an SVG whose groups are named parts (the way you would export it from Illustrator /
// Inkscape / Affinity). 400 units tall, feet at y = 400. "scarf" has no body-part name: it binds to the nearest bone (shown with ⚠).
export const SAMPLE_CHARACTER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 410">
  <g id="character">
    <g id="leg_r"><path d="M158 196 L190 196 L188 300 L186 392 L160 392 L160 300 Z" fill="#3b5b8c" stroke="#1c1c24" stroke-width="3"/></g>
    <g id="leg_l"><path d="M210 196 L242 196 L240 300 L240 392 L214 392 L212 300 Z" fill="#3b5b8c" stroke="#1c1c24" stroke-width="3"/></g>
    <g id="foot_r"><ellipse cx="168" cy="396" rx="22" ry="9" fill="#2a2a30"/></g>
    <g id="foot_l"><ellipse cx="232" cy="396" rx="22" ry="9" fill="#2a2a30"/></g>
    <g id="arm_r"><path d="M124 104 L150 104 L146 170 L144 232 L124 232 L122 170 Z" fill="#e0574f" stroke="#1c1c24" stroke-width="3"/></g>
    <g id="arm_l"><path d="M250 104 L276 104 L278 170 L276 232 L256 232 L254 170 Z" fill="#e0574f" stroke="#1c1c24" stroke-width="3"/></g>
    <g id="torso"><rect x="146" y="96" width="108" height="112" rx="22" fill="#e0574f" stroke="#1c1c24" stroke-width="3"/><path d="M200 104 L200 200" stroke="#9a2f2a" stroke-width="3"/></g>
    <g id="hand_r"><circle cx="134" cy="242" r="13" fill="#f4d5be" stroke="#1c1c24" stroke-width="3"/></g>
    <g id="hand_l"><circle cx="266" cy="242" r="13" fill="#f4d5be" stroke="#1c1c24" stroke-width="3"/></g>
    <g id="scarf"><path d="M164 92 Q200 112 236 92 L236 106 Q200 126 164 106 Z" fill="#f2c94c" stroke="#1c1c24" stroke-width="3"/></g>
    <g id="head"><circle cx="200" cy="52" r="44" fill="#f4d5be" stroke="#1c1c24" stroke-width="3"/><circle cx="184" cy="50" r="5" fill="#1c1c24"/><circle cx="216" cy="50" r="5" fill="#1c1c24"/><path d="M186 70 Q200 80 214 70" fill="none" stroke="#1c1c24" stroke-width="3"/><path d="M158 40 Q170 2 200 6 Q236 4 244 40 Q220 22 200 24 Q176 22 158 40 Z" fill="#6b4a2e"/></g>
  </g>
</svg>`;
