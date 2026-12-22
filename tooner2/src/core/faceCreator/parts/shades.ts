// @ts-nocheck
// Face Creator engine - your own shades (round 2, approved mockup section 6): soft shapes on the face, each clipped by a part you pick
// (Face, Nose, Lips, Neck or none), moved / scaled / turned by dragging it (part "shd_<id>") and bent with ▦ FFD like any part.
// P.shades = [{ id, kind, clip, col ('' = a shade of the skin), op, blur, mirror, hide, pts (drawn: [x, y] in half face widths / head heights) }]
export function install(FCX: any): void {
(function (X) {
'use strict';
const { lerp, clamp, f, adj, curve } = X;
X.SHADE_KINDS = ['cheekbone', 'eye socket', 'nose side', 'under lip', 'jaw', 'temple', 'forehead light'];
X.SHADE_CLIPS = ['Face', 'Nose', 'Lips', 'Neck', 'none'];
const PAIRED = { cheekbone: 1, 'eye socket': 1, 'nose side': 1, jaw: 1, temple: 1 };
/** A new shade of this kind (the defaults the panel adds). */
X.newShade = function (kind, pts) {
  const id = Math.random().toString(36).slice(2, 7);
  return { id, kind, clip: kind === 'under lip' || kind === 'forehead light' || kind === 'drawn' ? 'Face' : 'Face', col: kind === 'forehead light' ? '#fff4e6' : '', op: kind === 'forehead light' ? 0.4 : 0.5, blur: kind === 'forehead light' ? 7 : 4, mirror: !!PAIRED[kind], hide: false, ...(pts ? { pts } : {}) };
};
const ell = (cx, cy, rx, ry) => `M${f(cx - rx)} ${f(cy)}a${f(rx)} ${f(ry)} 0 1 0 ${f(rx * 2)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-rx * 2)} 0Z`;
/** The shape (the left one for paired kinds) in face coordinates + its middle (the turn / scale pivot). */
X.shadeShape = function (sh, G, P) {
  const k = G.ew / 44;
  switch (sh.kind) {
    case 'cheekbone': return { d: curve([[-G.cx * 1.02, G.ny - 14], [-G.cx * 0.62, G.ny - 3], [-G.cx * 0.3, G.ny + 6], [-G.cx * 0.62, G.ny + 15], [-G.cx * 1.02, G.ny + 8]], true), c: [-G.cx * 0.68, G.ny + 3] };
    case 'eye socket': { const x = -(G.ex - G.ew * 0.42), y = G.ey - 11 * k; return { d: ell(x, y, 7 * k, 11 * k), c: [x, y] }; }
    case 'nose side': return { d: curve([[-7, G.ey + 6], [-11, G.ny - 6], [-13, G.ny + 2], [-8, G.ny + 3], [-5, G.ey + 6]], true), c: [-9, (G.ey + G.ny) / 2] };
    case 'under lip': { const y = G.my + 13 + 10 * (P.lipLow || 1); return { d: ell(0, y, G.mw * 0.32, 5.5), c: [0, y] }; }
    case 'jaw': return { d: curve([[-G.cx * 1.0, G.cy + 14], [-G.jx * 0.95, G.jy], [-G.chx * 1.15, G.chinY - 4], [-G.chx * 0.9, G.chinY - 16], [-G.jx * 0.78, G.jy - 14], [-G.cx * 0.86, G.cy + 14]], true), c: [-G.jx * 0.85, G.jy - 4] };
    case 'temple': { const x = -G.tx * 0.9, y = G.ty - 10; return { d: ell(x, y, 13, 22), c: [x, y] }; }
    case 'forehead light': { const y = lerp(G.top, G.ty, 0.55); return { d: ell(0, y, G.tx * 0.55, 20), c: [0, y] }; }
    case 'drawn': { const pts = (sh.pts || []).map(q => [q[0] * G.cx, lerp(G.top, G.chinY, q[1])]); if (pts.length < 3) return null; const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length; return { d: curve(pts, true), c: [cx, cy] }; }
  }
  return null;
};
/** The clip shape of a target part, in face coordinates. */
X.shadeClipD = function (target, G, P) {
  if (target === 'Face') return G.facePath;
  if (target === 'Neck') return G.neckPath;
  if (target === 'Lips') return G.lipShape;
  if (target === 'Nose') return ell(0, G.ny - 12, 14 + 8 * P.noseW, 18 + 10 * P.noseL);
  return null;
};
/** The shades clipped by `target` (Face also draws the unclipped ones). */
X.drawShades = function (P, G, target) {
  const list = Array.isArray(P.shades) ? P.shades : []; let o = '';
  for (const sh of list) {
    if (sh.hide) continue;
    const clip = sh.clip || 'Face'; if (clip !== target && !(target === 'Face' && clip === 'none')) continue;
    const S = X.shadeShape(sh, G, P); if (!S) continue;
    const id = sh.id, p = 'shd_' + id, col = sh.col || adj(P.skin, -0.35), op = clamp(sh.op ?? 0.5, 0, 1), blur = Math.max(0, sh.blur ?? 4);
    const body = `<path d="${S.d}" fill="${col}" opacity="${f(op)}"${blur > 0.05 ? ` filter="url(#shf_${id})"` : ''}/>`;
    let inner = X.place(P, p, body, S.c[0], S.c[1]);
    if (sh.mirror) inner += `<g transform="scale(-1,1)">${X.place(P, p, body, S.c[0], S.c[1], -1)}</g>`;
    const cd = clip === 'none' ? null : X.shadeClipD(clip, G, P);
    o += `<defs>${blur > 0.05 ? `<filter id="shf_${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${f(blur)}"/></filter>` : ''}${cd ? `<clipPath id="shc_${id}"><path d="${cd}"/></clipPath>` : ''}</defs>` + (cd ? `<g clip-path="url(#shc_${id})">${inner}</g>` : inner);
  }
  return o;
};
X.def('Colour & shading', [{ h: '🌓 Your own shades', k: 'shades', l: 'Shades', t: 'shades', d: null }]);
})(FCX);
}
