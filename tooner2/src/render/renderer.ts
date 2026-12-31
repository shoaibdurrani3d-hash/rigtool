// The viewport / export renderer. Vector shapes stay vectors in the document; each one is rasterised at the size it has on screen (half-octave
// zoom buckets), in batches by the worker pool, packed into an atlas held in ONE texture array; the GPU (WebGL2) composites with instanced draws.
// Panning never re-rasterises; moving / rotating neither; zooming re-rasterises only shapes that cross a bucket (the old bitmap is drawn scaled meanwhile).
// No flicker: a shape whose content changed keeps showing its previous bitmap until the new one arrives, and a few small changed shapes
// (an edit) are rasterised on the spot. Stage 1: camera parallax by depth, depth haze, blend modes, glow sprites, post effects (post.ts).
// Stage 2 motion: drift / bob / twinkle change a shape's matrix or alpha per frame (no new bitmap); wind sway BENDS the bitmap on the GPU
// (the quad is drawn as rows, each row pushed sideways by the bend curve), so a whole forest moves without re-rasterising anything.
import { softRuns } from "../core/camera";
import { affApply, affInv, affMul, affOf, affScale, camAff, camView, geomBox, hashStr, loadTexture, nodeCam, onScreen, strokePad, texReady, worldAff, type Aff } from "../core/geom";
import type { Blend, Id, Light, Scene, SceneNode, ShapeNode, Wind } from "../core/types";
import type { BumpSpec, CastSpec, MaskSpec } from "../core/masks";
import { depthSortRuns, drawOrder, zSorted } from "../core/doc";
import { behindMaskItems, jointMaskItems } from "../core/outlineMerge";
import { stageSort } from "../core/stage";
import { mapLightOf, specFor, type MapSpec } from "../core/objmaps";
import { MAP_SKIP, mapArt, mapRes, renderMaps, type MapArt } from "./objmapGen";
import { blobShape, dayShadowAt, sunStretch, type DayKey } from "../core/dayshadow";
import { angleDir, lightDir, lightShadows, lightSources, mainLight, shadeFrom, shadeLayers, topShadows, type Aim, type ShadeSpec } from "../core/shading";
import { bob, drift, noise1, seedOf, swayBend, twinkle } from "../core/motion";
import { gustAt, gustField, sceneShake } from "../core/scenePilot";
import { glowOf, lampOf } from "../core/anim";
import { effectOf, modIndex, type WindMod } from "../core/mods";
import { poseNode } from "../core/anim";
import { physicsAt } from "../core/physics";
import { DEFORM, freezeTime } from "../core/mods";
import { applySun, kelvinRGB, shadowAim, shadowXform } from "../core/sun";
import { deformShape, ffdParts, ffdSetIndex, targetBox, type DefCtx } from "../core/deform";
import { shatterPieces } from "../core/shatter";
import { fontsChanged, loadUserFont } from "../core/fonts";
import { layoutTM, tmDisplay, tmPlateState, tmState, tmTimes, unitIndex, type TMSpec, type TMU } from "../core/textmotion";
import { flashShape, screenFx } from "../core/captions";
import { appearOf, cardAnim, cardOf, meterAt, meterLabel } from "../core/cards";
import { gridLines, warpBox, warpPoint, type Warp } from "../core/warp";
import { layerSkin } from "../core/freeBones";
import { drawnAt, emitOf, emVal, lightReal, type Drawn, type RealFx } from "../core/particles";
import { effectLight, envFor, fxKey, matchOf, ownOf, sceneLight, type FxEnv, type FxLight } from "../core/fxMatch";
import { RealGL } from "./realFx";
import { ApartLayer, AreaMasks, BurnGL, type BurnDraw } from "./fxLayer";
import { burnAmt, burnOf } from "../core/fxBurn";
import { baseOf as fxBaseOf, boxOfFx, depthAt, halves, markAt, marksOf, onWater, placeOf, standsOf, topSheet, type Base, type Mark } from "../core/fxGround";
import { GroundGL } from "./fxGround";
import { areaOf, cutsOff } from "../core/fxArea";
import { ParticleGL } from "./particlesGL";
import { sfxAmount, sfxOf, sfxVal, SXK } from "../core/shaderFx";
import { ShaderFxGL } from "./shaderFxGL";
import { valueAt } from "../core/anim";
import "./layerEdge";      // registers the Subdivision mesh of each layer (Density / Expand / Alignment)
import { anchorOf, arrowPoints, boxEdge, drawOnGeom, drawOnOf, headGeom, polyD, trimPoints, type Callout } from "../core/callout";
// deformed shapes: cached per node object + frame + modifier settings (playback loops reuse them; one frame = one new outline)
const DEF = new WeakMap<object, Map<string, ShapeNode>>();
function deformCached(scene: Scene, nd: ShapeNode, dc: DefCtx[], time: number): ShapeNode | null {
  const f = Math.round(time * (scene.anim?.fps ?? 24)), key = f + "|" + JSON.stringify(dc.map((c) => [c.m.id, c.m.p, c.target, c.i]));
  let m = DEF.get(nd); if (!m) DEF.set(nd, (m = new Map()));
  const hit = m.get(key); if (hit) return hit;
  const r = deformShape(scene, nd, dc, time); if (!r) return null;
  const out: ShapeNode = { ...nd, geom: r.geom, ...(r.fill !== undefined ? { fill: r.fill } : {}), ...(r.stroke !== undefined ? { stroke: r.stroke } : {}) };
  if (m.size > 600) m.clear(); m.set(key, out); return out;
}
import { Atlas, type Slot } from "./atlas";
import { RasterPool } from "./rasterPool";
import { measure, rasterBatch, type BatchResult, type MaskItem, type RasterBump, type RasterJob, type RasterMask } from "./raster";
import { Post, lookActive } from "./post";
import { GPU_MAX, GpuRaster, gpuCan, type GpuJob } from "./gpuRaster";
import { GpuSoft, gpuSoftCan, twice } from "./gpuSoft";
import { loadTipImg, tipImgReady } from "../core/brushEngine";

export interface View { cx: number; cy: number; zoom: number }      // world point at the canvas centre, CSS px per world unit
interface Entry { slot: Slot; x0: number; y0: number; w: number; h: number }
export interface RenderStats { ms: number; items: number; drawn: number; calls: number; queued: number; pages: number; textures: number; sync: number; post: boolean; gpu?: number }

const VS = `#version 300 es
layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec4 aRect; layout(location=3) in vec4 aUV; layout(location=4) in vec4 aTint; layout(location=5) in vec4 aLH; layout(location=6) in vec4 aSw; layout(location=7) in vec4 aWa; layout(location=8) in vec4 aFx; layout(location=9) in vec4 aNm; layout(location=10) in vec4 aNp; layout(location=11) in vec4 aNq; layout(location=12) in vec4 aSc; layout(location=13) in vec4 aW0;
uniform vec3 uView; uniform vec2 uSize; uniform float uTime; out vec2 vUV; out vec4 vTint; flat out float vLayer; flat out float vHaze; out vec2 vW; flat out vec4 vWa; flat out float vFade; flat out vec4 vFx; flat out vec4 vNm; flat out vec4 vNp; flat out vec4 vNq; flat out vec4 vSc; flat out vec4 vM;
const vec2 Q[6] = vec2[6](vec2(0.,0.), vec2(1.,0.), vec2(0.,1.), vec2(1.,0.), vec2(1.,1.), vec2(0.,1.));
void main() {
  vec2 q = Q[gl_VertexID], l = mix(aRect.xy, aRect.zw, q);      // corners (x0, y0, x1, y1): strips of a swaying shape share their edges exactly
  if (aSc.z > .5) l = q.x < .5 ? (q.y < .5 ? aRect.xy : aW0.zw) : (q.y < .5 ? aW0.xy : aRect.zw);      // a mesh-warp cell (A1): its 4 corners, each moved
  vec2 w = vec2(dot(aA, vec3(l, 1.)), dot(aB, vec3(l, 1.)));
  if (aSw.y > 0.) {      // wind sway: aSw = (root y, height, tip bend, flutter) in world units; bend grows with the square of the height above the root
    float f = clamp((aSw.x - w.y) / aSw.y, 0., 1.4); f *= f;
    float b = aSw.z * f + aSw.w * f * sin(uTime * 7.3 + aLH.z * 6.283 + w.y * 0.035);
    w.x += b; w.y += 0.5 * b * b / aSw.y;
  }
  vec2 s = (w - uView.yz) * uView.x + uSize * 0.5;
  vUV = mix(aUV.xy, aUV.zw, q); vTint = aTint; vLayer = aLH.x; vHaze = aLH.y; vW = w; vWa = aWa; vFade = aLH.w; vFx = aFx; vNm = aNm; vNp = aNp; vNq = aNq; vSc = aSc; vM = vec4(aA.x, aA.y, aB.x, aB.y);
  gl_Position = vec4(s.x / uSize.x * 2. - 1., 1. - s.y / uSize.y * 2., 0., 1.);
}`;
const FS = `#version 300 es
precision mediump float; precision mediump sampler2DArray;
in vec2 vUV; in vec4 vTint; flat in float vLayer; flat in float vHaze; in vec2 vW; flat in vec4 vWa; flat in vec4 vFx; flat in highp vec4 vNm; flat in highp vec4 vNp; flat in vec4 vNq; flat in vec4 vSc; flat in vec4 vM; uniform int uMapView; uniform sampler2DArray uTex; uniform vec3 uHaze; uniform highp float uTime; out vec4 o;
// object maps (9d): vNm, vNp.xy = world -> map uv (2 x 3), vNp.z = its atlas page, vNp.w = offset to the mask half; vNq = (form depth, sharp, rim, inner rim)
// uKey = toward the key light (x, y, z) + shade amount; uKeyR = rim colour + strength; uAmb = shadow tint
// uLB[i] = (blend 0 add / 1 multiply / 2 subtract, rim strength (negative = rim only), 1 = light of an effect, light height above the art (0 = no normals))
uniform vec4 uKey; uniform vec4 uKeyR; uniform vec4 uAmb; uniform vec4 uLB[8]; uniform float uGlob;
// real shadows (9f): uPol = per light (row), per direction (column) the distance to the first blocker (r), its id (g) and to the next other
// blocker (b), all / radius; uOcP[i] = light centre + radius in device px; uOc[i] = (strength, light size / softness, on); vSc.x = this object's caster id
uniform sampler2D uPol; uniform vec4 uOcP[8]; uniform vec4 uOc[8]; uniform highp vec2 uSize;
float blockAt(vec4 q, int my) { return (my > 0 && int(q.g * 255. + .5) == my) ? q.b : q.r; }      // uGlob = the global light (night / exposure) for lit objects; lamps add on top of it (Unity 2D)
uniform int uNL; uniform vec4 uLP[8]; uniform vec3 uLC[8]; uniform vec4 uLS[8]; uniform vec3 uRimC;      // lights: (x, y, radius, intensity), colour, spot (dir x, dir y, cos spread, is spot); sun rim colour
uniform vec4 uLX[8]; uniform vec4 uLY[8];      // range: (near 0..1, falloff 0 smooth / 1 linear / 2 inverse square / 3 constant, aspect, rotation rad); (cos hotspot, area half w, area half h, is area)
void main() {
  // style effects (A6), per object: vFx = (pixel block in device px, colour split in px, glitch amount, glitch seed)
  vec2 du = dFdx(vUV), dv = dFdy(vUV), uv = vUV;
  if (vFx.x > 1.) { vec2 fc = gl_FragCoord.xy, cc = (floor(fc / vFx.x) + .5) * vFx.x; uv += du * (cc.x - fc.x) + dv * (cc.y - fc.y); }      // pixelate: every pixel of a block reads the block's centre
  if (vFx.z > 0.) { float band = floor(gl_FragCoord.y / 7.), r = fract(sin(band * 12.9898 + floor(uTime * 12.) * 78.233 + vFx.w) * 43758.5453); if (r < vFx.z * .4) uv += du * (fract(r * 91.7) - .5) * 90. * vFx.z; }      // glitch: random bands slide sideways
  vec4 c = texture(uTex, vec3(uv, vLayer)) * vTint;
  if (vFx.y > 0.) { vec4 cr = texture(uTex, vec3(uv + du * vFx.y, vLayer)) * vTint, cb = texture(uTex, vec3(uv - du * vFx.y, vLayer)) * vTint; c = vec4(cr.r, c.g, cb.b, max(c.a, max(cr.a, cb.a))); }      // chromatic aberration
  if (vWa.z > 0. && c.a > 0.) {      // rim light: the edge that faces the sun (alpha just toward the light is empty) gets the light colour: sharp, like the references
    float a2 = texture(uTex, vec3(vUV + vWa.xy, vLayer)).a * vTint.a;
    c.rgb = mix(c.rgb, uRimC * c.a, clamp((c.a - a2) / max(c.a, 1e-3), 0., 1.) * vWa.z);
  }
  // object maps (9d): this pixel's normal (the object's form) and rim masks, read from the object's own map
  bool sf = vNq.x > 0. && c.a > 0.; vec3 N = vec3(0., 0., 1.); float rimM = 0., nlen = 0., pS = 1.; vec2 nxy = vec2(0.);
  float rw = mix(.45, .012, clamp(vNq.y, 0., 1.));      // terminator width: soft .. sharp
  if (sf) {
    highp vec2 muv = vec2(vNm.x * vW.x + vNm.y * vW.y + vNm.z, vNm.w * vW.x + vNp.x * vW.y + vNp.y);
    vec3 nt = texture(uTex, vec3(muv, vNp.z)).rgb; vec3 mk = texture(uTex, vec3(muv + vec2(vNp.w, 0.), vNp.z)).rgb;
    pS = mix(.4, 1.8, mk.b);      // the light / dark painted in the art: lifted off, the lights put it back
    vec2 nl = vec2(nt.r * 2. - 1., 1. - nt.g * 2.);      // y down (maps store green = up)
    vec2 nw = inverse(mat2(vNm.x, vNm.w, vNm.y, vNp.x)) * nl; nlen = length(nl);
    if (length(nw) > 1e-6) nxy = normalize(nw);
    N = normalize(vec3(nxy * nlen * vNq.x, max(nt.b * 2. - 1., .08)));
    rimM = clamp(mk.r * vNq.z + mk.g * vNq.w, 0., 1.5);
    if (uMapView == 1) { o = vec4(nt * c.a, c.a); return; }
    if (uMapView == 2) { o = vec4(vec3(mk.r, mk.g, 0.) * c.a, c.a); return; }
    c.rgb = min(c.rgb / pow(pS, .85), vec3(c.a));
  }
  if (sf && uKey.w > 0.) {      // the key light (sun / moon / top-left): a terminator across the object's form - lit side clean, the far side in the
    // shadow tint; sharp = a hard toon edge, soft = a smooth blend; a higher light leaves less of the object in shadow
    vec3 Lk = normalize(uKey.xyz); float lit = smoothstep(-rw, rw, dot(N.xy, normalize(Lk.xy + 1e-6)) + Lk.z * .55);
    c.rgb *= mix(vec3(1. - uKey.w) + uKey.w * uAmb.rgb, uKeyR.rgb * (1. + .25 * uKey.w), lit);      // shadow side: tinted; lit side: the key light's colour
    if (rimM > 0. && uKeyR.a > 0. && length(Lk.xy) > 1e-3) c.rgb += uKeyR.rgb * c.a * rimM * uKeyR.a * smoothstep(.1, .45, dot(nxy * min(1., nlen * 2.), normalize(Lk.xy)));
  }
  vec3 alb = c.rgb;      // the art before the global light: lamps light this
  if (vNq.x != 0. && c.a > 0.) c.rgb *= uGlob;
  int m = int(vWa.w + .5);
  if (m > 0 && c.a > 0.) {      // point / spot lights light the objects near them (warm pools on benches, trees, walls)
    vec3 add = vec3(0.), mul = vec3(1.), sub = vec3(0.), rimA = vec3(0.), fxa = vec3(0.);
    for (int i = 0; i < 8; i++) {
      if (i >= uNL) break;
      if (((m >> i) & 1) == 0) continue;
      vec2 d = vW - uLP[i].xy; float cr = cos(uLX[i].w), sr = sin(uLX[i].w);
      vec2 q = vec2(cr * d.x + sr * d.y, -sr * d.x + cr * d.y); q.y *= uLX[i].z;      // into the light's own (turned, stretched) space
      float dist = uLY[i].w > .5 ? length(max(abs(q) - uLY[i].yz, 0.)) : length(q);      // area: distance from its rectangle
      float t = clamp((dist / uLP[i].z - uLX[i].x) / max(1. - uLX[i].x, 1e-3), 0., 1.); int ft = int(uLX[i].y + .5);
      float f = ft == 1 ? 1. - t : ft == 2 ? (1. / (1. + 16. * t * t) - 1. / 17.) * 17. / 16. : ft == 3 ? 1. - step(1., t) : (1. - t) * (1. - t);
      if (uLS[i].w > .5) f *= smoothstep(uLS[i].z, max(uLY[i].x, uLS[i].z + .02), dot(d / max(length(d), 1e-3), uLS[i].xy));      // spot: soft from the cone edge to the hotspot
      vec4 B = uLB[i]; float I = uLP[i].w * f;
      if (I <= 0.) continue;
      if (uOc[i].z > .5) {      // real shadows: is something between the light and this pixel (an object never shadows itself)
        vec2 fp = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y), dd = fp - uOcP[i].xy; float dist = length(dd) / uOcP[i].z;
        if (dist < 1.) {
          float u = (atan(dd.y, dd.x) + 3.14159265) / 6.28318531, row = (float(i) + .5) / 8.; int my = int(vSc.x + .5);
          float d0 = blockAt(texture(uPol, vec2(u, row)), my), pen = uOc[i].y * max(0., dist - d0) / max(dist, .02) / 6.28318531, vis = 0.;
          float jt = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);      // per-pixel jitter: smooth penumbra, no stripes
          for (int k = 0; k < 12; k++) vis += step(dist, blockAt(texture(uPol, vec2(u + ((float(k) + jt) / 12. - .5) * 2. * pen, row)), my) + .006);
          I *= mix(1., vis / 12., uOc[i].x);
          if (I <= 0.) continue;
        }
      }
      float lit = 1.;
      if (sf && B.w > 0.) {      // with the object's map: the side facing the lamp gets its light, the far side little; rim on edges facing it
        vec3 Lp = normalize(vec3(uLP[i].xy - vW, B.w));
        lit = mix(.08, 1.2, smoothstep(-rw, rw, dot(N.xy, normalize(Lp.xy + 1e-6)) + Lp.z * .55));
        if (rimM > 0. && length(Lp.xy) > 1e-3) rimA += uLC[i] * min(B.z > .5 ? .5 : 1.2, I * 2.2) * rimM * abs(B.y) * smoothstep(.1, .45, dot(nxy * min(1., nlen * 2.), normalize(Lp.xy)));
      }
      if (B.y < 0.) continue;      // a rim-only light
      if (B.x > 1.5) sub += uLC[i] * I * lit;
      else if (B.x > .5) mul *= mix(vec3(1.), uLC[i], clamp(I * lit, 0., 1.));      // negative light: darkens toward its colour (black = shadow)
      else if (B.z > .5) fxa += uLC[i] * I * lit;
      else add += uLC[i] * I * lit;
    }
    { vec3 x = fxa * (alb * 1.5 + c.a * .07); float m = max(x.r, max(x.g, x.b)), room = max(.03, (c.a - max(c.r, max(c.g, c.b))) * .68); if (m > 1e-4) c.rgb += x * room * (1. - exp(-m / room)) / m; }      // light of an effect: strong on dark ground, on bright skin only as far as there is room, so nobody inside a fire burns out to white
    c.rgb += add * (alb * .75 + c.a * .06); c.rgb *= mul; c.rgb = max(c.rgb - sub * c.a * .6, 0.); c.rgb += rimA * c.a;
  }
  c.rgb = mix(c.rgb, uHaze * c.a, vHaze); o = c; if (vSc.y > .5) o.a = 0.;
}`;
// real shadows (9f), pass 1: every shadow caster's art into a small mask (red = its id) - pass 2 (FSP): per light and direction, march out
// from the light to the first blocker and to the next OTHER blocker
const FSO = `#version 300 es
precision mediump float; precision mediump sampler2DArray;
in vec2 vUV; in vec4 vTint; flat in float vLayer; flat in vec4 vSc; uniform sampler2DArray uTex; out vec4 o;
void main() { if (vSc.x < .5) discard; float a = texture(uTex, vec3(vUV, vLayer)).a * vTint.a; if (a < .4) discard; o = vec4(vSc.x / 255., 0., 0., 1.); }`;
const VSP = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const FSP = `#version 300 es
precision highp float; uniform sampler2D uOcc; uniform vec4 uOcP[8]; uniform vec2 uScr; out vec4 o;
void main() {
  int i = int(gl_FragCoord.y); vec4 L = uOcP[i]; if (L.z <= 0.) { o = vec4(1., 0., 1., 1.); return; }
  float ang = gl_FragCoord.x / 1024. * 6.28318531 - 3.14159265; vec2 dir = vec2(cos(ang), sin(ang));
  float d1 = 1., d2 = 1., id1 = 0.; bool hit = false;
  for (int k = 0; k < 160; k++) {
    float t = (float(k) + .5) / 160.; vec2 p = L.xy + dir * t * L.z, uv = p / uScr;
    if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) continue;
    vec4 q = texture(uOcc, vec2(uv.x, 1. - uv.y)); if (q.a < .5) continue;
    float id = floor(q.r * 255. + .5);
    if (!hit) { hit = true; d1 = t; id1 = id; } else if (id != id1) { d2 = t; break; }
  }
  o = vec4(d1, id1 / 255., d2, 1.);
}`;
// overlay / colour blend: reads the backdrop (a copy of what is drawn so far) and mixes by the shape's alpha (blending off)
const FSX = `#version 300 es
precision highp float; precision mediump sampler2DArray;
in vec2 vUV; in vec4 vTint; flat in float vLayer; flat in float vHaze; in vec2 vW; flat in vec4 vWa; flat in float vFade;
uniform sampler2DArray uTex; uniform sampler2D uBack; uniform vec2 uSize; uniform int uMode; uniform vec3 uHaze; uniform vec3 uView; uniform float uTime; uniform float uGlob; out vec4 o;
float lum(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
vec3 setLum(vec3 c, float l) { c += l - lum(c); float L = lum(c), n = min(min(c.r, c.g), c.b), x = max(max(c.r, c.g), c.b);
  if (n < 0.) c = L + (c - L) * L / (L - n); if (x > 1.) c = L + (c - L) * (1. - L) / (x - L); return c; }
void main() {
  vec4 s = texture(uTex, vec3(vUV, vLayer)) * vTint; s.rgb = mix(s.rgb, uHaze * s.a, vHaze);
  vec4 d = vec4(texture(uBack, gl_FragCoord.xy / uSize).rgb, 1.);
  vec3 sc = s.a > 0. ? s.rgb / s.a : vec3(0.), r;
  if (uMode == 0) r = mix(2. * sc * d.rgb, 1. - 2. * (1. - sc) * (1. - d.rgb), step(.5, d.rgb));
  else if (uMode == 1) r = setLum(sc, lum(d.rgb));
  else {      // water: mirror what is drawn behind, around the water line (vWa.x), with moving ripples; fades with depth
    sc *= uGlob; float dy = max(0., vW.y - vWa.x), fk = clamp(1. - dy / max(1., vFade), 0., 1.);
    float wob = (sin(vW.y * vWa.z + uTime * 2.4) * .6 + sin(vW.y * vWa.z * 2.3 - uTime * 3.1 + vW.x * .004) * .4) * vWa.y * (.4 + .6 * (1. - fk * .5));
    vec2 sp = (vec2(vW.x + wob, vWa.x - dy + wob * .15) - uView.yz) * uView.x + uSize * .5, uv = vec2(sp.x / uSize.x, 1. - sp.y / uSize.y);
    float ok = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);
    r = mix(sc, texture(uBack, uv).rgb * mix(vec3(1.), sc, .35), vWa.w * fk * fk * ok);
  }
  o = vec4(mix(d.rgb, r, s.a), d.a + s.a * (1. - d.a));
}`;
const GLOB = [0, 0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0];
const CAST_KIND = /^(pine|roundtree|bush|cactus|rock|building|bench|fence|tent|lamp)$/;      // generators that block light by default      // instance: no map, takes the global light
const GRID_PX = 20, MAX_GRID = 24, FLOATS = 54, MAX_ROWS = 8, MAX_LAYERS = 8, SYNC_JOBS = 6, SYNC_PX = 1.5e6;
const BLEND_CODE: Record<Blend, number> = { normal: 0, multiply: 1, screen: 2, add: 3, overlay: 4, color: 5 };
const WATER = 6;      // reads the backdrop like overlay / colour (shader mode 2)
const KEYS = new WeakMap<object, string>();
const tmNodes = new WeakMap<object, Map<string, ShapeNode>>();
const tmLayout = new WeakMap<object, { w: number; h: number; n: number }>();      // a Text Motion spec's block size + unit count (callout arrows)
const tmBox = (spec: TMSpec) => { let v = tmLayout.get(spec); if (!v) { const L = layoutTM(spec), pad = spec.style.plate ? spec.style.plate.pad : 0; v = { w: L.w + pad * 2, h: L.h + pad, n: unitIndex(L.units).n }; tmLayout.set(spec, v); } return v; };      // Text Motion: blurred / counting / scrambled copies of a unit's shape      // nodes are immutable: their raster key is computed once
const OBJ = new WeakMap<object, string>();       // geometry / paint objects are shared by generated items: hash each one once
const objKey = (o: object | null) => { if (!o) return "-"; let k = OBJ.get(o); if (!k) { k = hashStr(JSON.stringify(o)); OBJ.set(o, k); } return k; };
// V6 FFD: how much a cage warp stretches the shape at most (sampled on its box) - the bitmap is drawn that much finer, so a stretched
// part stays sharp (bucketed with the scale, so it is re-drawn only when the stretch crosses a step)
function cageStretch(w: Warp, b: { x0: number; y0: number; x1: number; y1: number }): number {
  const n = 4, P: [number, number][] = [], dx = (b.x1 - b.x0) / n, dy = (b.y1 - b.y0) / n; let r = 1;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) P.push(warpPoint(w, b.x0 + dx * i, b.y0 + dy * j));
  const B = w.kind === "cage" && w.base ? w.base : null, R = B ? (x: number, y: number) => warpPoint(B, x, y) : (x: number, y: number) => [x, y] as [number, number];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const a = P[j * (n + 1) + i], ra = R(b.x0 + dx * i, b.y0 + dy * j);
    if (i < n) { const q = P[j * (n + 1) + i + 1], rq = R(b.x0 + dx * (i + 1), b.y0 + dy * j); r = Math.max(r, Math.hypot(q[0] - a[0], q[1] - a[1]) / Math.max(1e-9, Math.hypot(rq[0] - ra[0], rq[1] - ra[1]))); }
    if (j < n) { const q = P[(j + 1) * (n + 1) + i], rq = R(b.x0 + dx * i, b.y0 + dy * (j + 1)); r = Math.max(r, Math.hypot(q[0] - a[0], q[1] - a[1]) / Math.max(1e-9, Math.hypot(rq[0] - ra[0], rq[1] - ra[1]))); }
  }
  return Math.min(3, r);
}
export const bucket = (s: number) => Math.min(32, Math.max(1 / 32, Math.pow(2, Math.round(Math.log2(Math.max(1e-6, s)) * 2) / 2)));
const hex = (c: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})/i.exec(c.trim()); const v = m ? parseInt(m[1], 16) : 0x808080; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };

// E6: the scene take's camera shake on top of the caption shakes
// (a sky: as wide as the picture, from its top down over at least half of it - the backdrop, for the blur by depth)
const fills = (m: Aff, b: { x0: number; y0: number; x1: number; y1: number }, w: number, h: number): boolean => { if (Math.abs(m[1]) + Math.abs(m[2]) > 1e-3 * (Math.abs(m[0]) + Math.abs(m[3]))) return false; const X = [m[0] * b.x0 + m[4], m[0] * b.x1 + m[4]], Y = [m[3] * b.y0 + m[5], m[3] * b.y1 + m[5]]; return Math.min(...X) <= w * 0.02 && Math.max(...X) >= w * 0.98 && Math.min(...Y) <= h * 0.02 && Math.max(...Y) >= h * 0.5; };
const withShake = <T extends { dx: number; dy: number }>(f: T, k: { dx: number; dy: number }): T => (k.dx || k.dy ? { ...f, dx: f.dx + k.dx, dy: f.dy + k.dy } : f);
export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private progX: WebGLProgram;
  private progO!: WebGLProgram; private progP!: WebGLProgram; private vaoP!: WebGLVertexArrayObject;      // real shadows (9f)
  private locO: Record<string, WebGLUniformLocation | null> = {}; private locP: Record<string, WebGLUniformLocation | null> = {};
  private occT: { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number } | null = null; private polT: { tex: WebGLTexture; fb: WebGLFramebuffer } | null = null;
  private occU = { P: new Float32Array(32), O: new Float32Array(32), on: false };
  private vbo: WebGLBuffer;
  private vao: WebGLVertexArrayObject;
  private tex: WebGLTexture | null = null;
  private back: { tex: WebGLTexture; w: number; h: number; hdr: boolean } | null = null;
  private drawingHdr = false;
  private layers = 0;
  private atlas: Atlas;
  private entries = new Map<string, Entry>();          // content@k -> slot
  private byContent = new Map<string, number[]>();     // content -> buckets available
  private lastByNode = new Map<string, string>();      // node id -> the last key drawn for it (shown while its new content rasterises)
  private white: Slot | null = null;
  private frame = 0;
  private lightU = { n: 0, P: new Float32Array(32), C: new Float32Array(24), S: new Float32Array(32), X: new Float32Array(32), Y: new Float32Array(32), rim: [1, 1, 1], K: new Float32Array(4), KR: new Float32Array(4), A: new Float32Array(4), B: new Float32Array(32) };      // light uniforms of this frame
  lightsUsed: { x: number; y: number; r: number; color: string; auto: boolean }[] = [];      // test / overlay hook
  private pageUsed: number[] = [];      // atlas page -> last frame that drew from it (the least recently used page is evicted first)
  private pageExact: number[] = [];     // atlas page -> last frame that drew a CURRENT bitmap from it (not only stand-ins for bitmaps on their way)
  private standIn = false;
  private data = new Float32Array(FLOATS * 1024);
  private grid = new Float32Array(2 * 26 * 26);      // A1 mesh warp: the warped grid corners of the shape being pushed
  private blends: number[] = [];      // per instance: blend code (a swaying shape is pushed as a few horizontal strips, so sway never splits a draw call)
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private locX: Record<string, WebGLUniformLocation | null> = {};
  private post: Post;
  readonly pool: RasterPool;
  stats: RenderStats = { ms: 0, items: 0, drawn: 0, calls: 0, queued: 0, pages: 0, textures: 0, sync: 0, post: false };
  prof: { uploadMs: number; uploads: number; syncMs: number; syncJobs: number; evictions?: number; tidies?: number; gpuMs?: number; gpuJobs?: number; warpCells?: number } = { uploadMs: 0, uploads: 0, syncMs: 0, syncJobs: 0 };
  onDirty: () => void = () => {};
  private texLoading = new Set<string>();
  private fontsSent = new Set<string>();      // user fonts already handed to the raster workers
  // a texture fill's picture / tile: loaded on this thread + sent to the raster workers first; false until ready (then a redraw)
  private texSent = new Set<string>();
  private texOk(scene: Scene, id: string): boolean {
    const t = scene.textures?.[id];
    if (t && !this.texSent.has(id)) { this.texSent.add(id); this.pool.addTexture(t); }      // owner 2026-12-10 (PNG layers missing in exported video): every renderer has its own raster workers - the exporter's new ones get the picture too, even when this thread loaded it long ago
    if (texReady(id)) return true;
    if (!t || this.texLoading.has(id)) return false;
    this.texLoading.add(id);
    void loadTexture(t).then(() => { this.texLoading.delete(id); this.onDirty(); });
    return false;
  }
  background = "#2a2a2e";
  showFrame = true;        // border + dimmed outside (viewport); off for exports

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false });
    if (!gl) throw new Error("WebGL2 is not available");
    this.gl = gl;
    const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || "shader"); return x; };
    const link = (fs: string) => { const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link"); return p; };
    this.prog = link(FS); this.progX = link(FSX); this.progO = link(FSO);
    { const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, VSP)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FSP)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "shadow link"); this.progP = p; }
    for (const u of ["uView", "uSize", "uTex", "uTime"]) this.locO[u] = gl.getUniformLocation(this.progO, u);
    for (const u of ["uOcc", "uOcP", "uScr"]) this.locP[u] = gl.getUniformLocation(this.progP, u);
    this.vaoP = gl.createVertexArray()!;
    for (const u of ["uView", "uSize", "uTex", "uHaze", "uTime", "uNL", "uLP", "uLC", "uLS", "uRimC", "uLX", "uLY", "uKey", "uKeyR", "uAmb", "uLB", "uMapView", "uGlob", "uPol", "uOcP", "uOc"]) this.loc[u] = gl.getUniformLocation(this.prog, u);
    for (const u of ["uView", "uSize", "uTex", "uHaze", "uBack", "uMode", "uTime", "uGlob"]) this.locX[u] = gl.getUniformLocation(this.progX, u);
    this.vao = gl.createVertexArray()!; this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (const loc of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]) { gl.enableVertexAttribArray(loc); gl.vertexAttribDivisor(loc, 1); }
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    this.atlas = new Atlas(Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE)), Math.min(MAX_LAYERS, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)));
    this.pool = new RasterPool((r) => this.receive(r));
    this.post = new Post(gl);
    try { this.gpu = new GpuRaster(gl); } catch { this.gpu = null; }
    try { this.soft = this.gpu ? new GpuSoft(gl, this.gpu) : null; } catch (e) { console.warn("GPU soft raster off:", e); this.soft = null; }      // GPU vector raster (falls back to the CPU path if anything is missing)
  }
  // GPU vector raster: on unless switched off (localStorage t2.gpuRaster = "off", for comparing / old machines)
  private gpu: GpuRaster | null = null; private soft: GpuSoft | null = null;
  gpuOn = (() => { try { return localStorage.getItem("t2.gpuRaster") !== "off"; } catch { return true; } })();

  // the texture array grows (1, 2, 4, 8 layers) by copying the old layers: GPU memory follows what the scene needs
  private ensureLayers(n: number) {
    if (n <= this.layers) return;
    const gl = this.gl, size = this.atlas.size, want = Math.min(this.atlas.maxPages, Math.max(n, this.layers ? this.layers * 2 : 1));
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, size, size, want);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    if (this.tex) {
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
      for (let l = 0; l < this.layers; l++) { gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.tex, 0, l); gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, 0, 0, size, size); }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(this.tex);
    }
    this.tex = t; this.layers = want;
  }
  private upload(slot: Slot, src: TexImageSource | Uint8Array) {
    const gl = this.gl;
    this.ensureLayers(slot.page + 1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !(src instanceof Uint8Array));      // raw bytes are already premultiplied (and WebGL2 forbids the flag for them)
    if (src instanceof Uint8Array) gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, slot.x, slot.y, slot.page, slot.w, slot.h, 1, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, slot.x, slot.y, slot.page, slot.w, slot.h, 1, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }
  private whiteSlot(): Slot {
    if (!this.white) { this.white = this.atlas.alloc(4, 4)!; this.upload(this.white, new Uint8Array(64).fill(255)); }
    return this.white;
  }
  // the atlas is full: free the least recently drawn page that the last frames did not use (old scenes go first, nothing on screen flickers)
  // stale = also a page that only showed stand-ins (old pictures of shapes whose new picture is on its way): when the atlas is full of
  // those, they pinned every page and the new pictures were never let in - a turning character kept old pieces forever (owner 2026-12-23)
  private evict(stale = false): boolean {
    let best = -1; const U = stale ? this.pageExact : this.pageUsed;
    for (let p = 0; p < this.atlas.pages.length; p++) { if (stale && this.white?.page === p) continue; const u = U[p] ?? -1; if (u < this.frame - 1 && (best < 0 || u < (U[best] ?? -1))) best = p; }
    if (best < 0) return false;
    this.dropPage(best); return true;
  }
  private dropped: number[] = [];      // pages emptied since the frame began (an allocation try that is taken back keeps them empty)
  private tight = 0;                   // when a frame last needed more room than the atlas has (its pictures were made smaller)
  private dropPage(best: number) {
    this.atlas.clearPage(best); if (this.dropped.length > 64) this.dropped.length = 0; this.dropped.push(best);
    for (const [k, e] of this.entries) if (e.slot.page === best) this.entries.delete(k);
    this.byContent.clear();
    for (const k of this.entries.keys()) { const at = k.lastIndexOf("@"), c = k.slice(0, at), list = this.byContent.get(c) || []; list.push(+k.slice(at + 1)); this.byContent.set(c, list); }
    if (this.white?.page === best) this.white = null;
    this.prof.evictions = (this.prof.evictions ?? 0) + 1;
  }
  // a page nothing in THIS frame draws from (live = the pages this frame's shapes need): the pictures of an earlier pose. A head that turns
  // changes ~90 shapes every frame; waiting two frames for their old pictures to leave filled all 8 pages, and a third of the new ones found
  // no room (owner 2026-12-25: jagged low-quality stand-ins and holes while the head moved)
  private evictFree(live: Set<number>): boolean {
    let best = -1;
    for (let p = 0; p < this.atlas.pages.length; p++) { if (live.has(p) || (this.pageUsed[p] ?? -1) === this.frame) continue; if (best < 0 || (this.pageExact[p] ?? -1) < (this.pageExact[best] ?? -1)) best = p; }
    if (best < 0) return false;
    this.dropPage(best); return true;
  }
  // a still background keeps a few pictures on EVERY page, so no page was ever free and a moving character's new drawings found no room: its
  // face went missing, a hand stayed behind (owner's 3D motion video, 2026-12-30). Every page is tidied in place: the pictures on screen are
  // packed together, the old poses between them go. (The page is copied aside once, then each picture back to its new place: no redraw, no flicker.)
  private aside: WebGLTexture | null = null; private crowded = false;
  private tidy(keep: Set<Entry>) {
    const gl = this.gl, size = this.atlas.size; if (!this.tex) return; const fb = gl.createFramebuffer(), on: { slot: Slot }[][] = this.atlas.pages.map(() => []);
    if (!this.aside) { this.aside = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.aside); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size, size); }
    for (const [k, e] of this.entries) if (!keep.has(e) && !(k.charCodeAt(0) === 77 && k.charCodeAt(1) === 124)) this.entries.delete(k); else on[e.slot.page]?.push(e);      // "M|": object maps stay
    if (this.white) on[this.white.page]?.push({ slot: this.white });
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); const lost = new Set<Slot>();
    for (let p = 0; p < on.length && p < this.layers; p++) {
      const L = on[p].sort((a, b) => b.slot.h - a.slot.h), pg = this.atlas.pages[p], was = L.map((e) => ({ ...e.slot })); if (!pg.used) continue; this.atlas.clearPage(p); if (!L.length) continue;
      gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.tex, 0, p); gl.bindTexture(gl.TEXTURE_2D, this.aside); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, size, pg.used);
      gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.aside, 0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
      L.forEach((e, i) => { const o = was[i], n = this.atlas.allocIn(p, o.w, o.h); if (!n) { lost.add(e.slot); return; } gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, n.x - 1, n.y - 1, p, o.x - 1, o.y - 1, o.w + 2, o.h + 2); e.slot.x = n.x; e.slot.y = n.y; });
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
    if (lost.size) { for (const [k, e] of this.entries) if (lost.has(e.slot)) this.entries.delete(k); if (this.white && lost.has(this.white)) this.white = null; }
    this.byContent.clear(); for (const k of this.entries.keys()) { const at = k.lastIndexOf("@"), c = k.slice(0, at), list = this.byContent.get(c) || []; list.push(+k.slice(at + 1)); this.byContent.set(c, list); }
    this.crowded = false; this.prof.tidies = (this.prof.tidies ?? 0) + 1;
  }
  private held = new Map<string, number>();      // bitmaps that found no room: not asked for again for a while (key -> time)
  private retryT: ReturnType<typeof setTimeout> | null = null;
  private retrySoon() { if (this.retryT) return; this.retryT = setTimeout(() => { this.retryT = null; this.onDirty(); }, 450); }
  private receive(r: BatchResult, quiet = false) {
    const T = performance.now();
    try {
      if (!r.bmp || !r.items.length) { r.bmp?.close(); if (!quiet) this.onDirty(); return; }
      let slot = this.atlas.alloc(r.W, r.H);
      while (!slot && r.W + 2 <= this.atlas.size && r.H + 2 <= this.atlas.size && this.evict()) slot = this.atlas.alloc(r.W, r.H);
      while (!slot && r.W + 2 <= this.atlas.size && r.H + 2 <= this.atlas.size && this.evict(true)) slot = this.atlas.alloc(r.W, r.H);
      if (!slot) { this.crowded = true; r.bmp.close(); const now = performance.now(); for (const it of r.items) this.held.set(it.key, now); this.retrySoon(); return; }      // full of bitmaps on screen: keep showing them (never wipe everything = no flicker); retry later
      this.upload(slot, r.bmp); r.bmp.close(); this.pageUsed[slot.page] = this.pageExact[slot.page] = this.frame;      // just arrived: not to be evicted before it is drawn
      for (const it of r.items) {
        this.entries.set(it.key, { slot: { page: slot.page, x: slot.x + it.px, y: slot.y + it.py, w: it.pw, h: it.ph }, x0: it.x0, y0: it.y0, w: it.w, h: it.h });
        const at = it.key.lastIndexOf("@"), c = it.key.slice(0, at), k = +it.key.slice(at + 1), list = this.byContent.get(c) || [];
        if (!list.includes(k)) list.push(k);
        this.byContent.set(c, list);
      }
      if (!quiet) this.onDirty();
    } finally { this.prof.uploadMs += performance.now() - T; this.prof.uploads++; }
  }
  private nearest(c: string, k: number): Entry | undefined {
    const alt = this.byContent.get(c);
    if (!alt?.length) return undefined;
    const kb = alt.reduce((a, q) => (Math.abs(Math.log2(q / k)) < Math.abs(Math.log2(a / k)) ? q : a));
    return this.entries.get(c + "@" + kb);
  }

  // draw the scene; dpr = device pixels per CSS px; time = seconds on the motion clock (0 = at rest)
  render(scene0: Scene, view0: View, css0: number, cssH0: number, dpr: number, hidden?: Set<Id>, time = 0) {
    const { scene, st: sunSt } = applySun(scene0);      // Sun & time: the look / sky / key light at the scene's time of day
    if (scene0.fonts) for (const fam in scene0.fonts) if (!this.fontsSent.has(fam)) {      // the user's own fonts: to the workers (before any job that uses them) and the page (measures)
      this.fontsSent.add(fam); const data = scene0.fonts[fam].data; this.pool.addFont({ family: fam, data });
      if (typeof document !== "undefined") void loadUserFont(document.fonts, fam, data).then(fontsChanged);
    }
    const T0 = performance.now(), gl = this.gl;
    this.frame++; this.particles = 0;
    if (this.held.size) { const now = performance.now(); for (const [k, t] of this.held) if (now - t > 400) this.held.delete(k); if (this.held.size) this.retrySoon(); }      // try those again (also when nothing else redraws)
    const W0 = Math.max(1, Math.round(css0 * dpr)), H0 = Math.max(1, Math.round(cssH0 * dpr));
    if (this.canvas.width !== W0 || this.canvas.height !== H0) { this.canvas.width = W0; this.canvas.height = H0; }
    // the camera's tilt (geom.ts camView): everything is drawn straight on a larger picture, which is then turned onto the canvas
    const VM = camView(scene.camera, scene.frame.w, scene.frame.h), turnA = VM ? Math.atan2(VM[1], VM[0]) : 0; let view = view0, W = W0, H = H0, cssW = css0, cssH = cssH0;
    if (VM) { const k = Math.hypot(VM[0], VM[1]), [cx, cy] = affApply(affInv(VM), view0.cx, view0.cy), c = Math.abs(VM[0] / k), s = Math.abs(VM[1] / k); view = { cx, cy, zoom: view0.zoom * k }; W = Math.min(this.maxTex, Math.ceil(W0 * c + H0 * s) + 2); H = Math.min(this.maxTex, Math.ceil(W0 * s + H0 * c) + 2); cssW = W / dpr; cssH = H / dpr; }
    const pxPerUnit = view.zoom * dpr, sz = this.atlas.size, look = scene.look, fw = scene.frame.w, fh = scene.frame.h, sfxScreen = withShake(screenFx(scene, time), sceneShake(scene, time)), cam = sfxScreen.dx || sfxScreen.dy || sfxScreen.zoom !== 1 ? { ...scene.camera, x: (scene.camera?.x ?? 0) + sfxScreen.dx, y: (scene.camera?.y ?? 0) + sfxScreen.dy, zoom: (scene.camera?.zoom ?? 1) * sfxScreen.zoom } : scene.camera;      // caption emotions shake / punch the camera
    const hazeK = look?.haze.strength ?? 0;
    // 1) visible shapes with their matrices + raster keys
    interface Vis { em?: number; sx?: { front: boolean; t: number }; nd: ShapeNode; m: Aff; o: number; c: string; k: number; key: string; gk?: string; gsize?: number; sw?: [number, number, number, number]; seed: number; wa?: [number, number, number, number]; fade?: number; fx?: [number, number, number, number]; mp?: { spec: MapSpec; oid: Id; oW: Aff }; under?: string; cid?: number; wp?: Warp; bn?: BurnDraw; shw?: boolean }
    const wind: Wind = scene.wind ?? { strength: 0, direction: 1, gustSize: 600, gustSpeed: 120 };
    const gusts = gustField(scene, Math.round(time * (scene.anim?.fps ?? 24)));      // E6: the mouse gusts blowing now
    const lampG = new Map<Id, number>(), lampGlow = (nd: SceneNode): number => {      // E6: a lamp's brightness (its glass, light cone and light)
      let q = nd.parent ? scene.nodes[nd.parent] : undefined; for (let i = 0; q && i < 4; i++) { if (lampOf(q)) { let v = lampG.get(q.id); if (v === undefined) lampG.set(q.id, (v = glowOf(q))); return v; } q = q.parent ? scene.nodes[q.parent] : undefined; } return 1; };
    const vis: Vis[] = [], jobs: RasterJob[] = [];
    let count = 0;
    const halfW = cssW / 2 / view.zoom, halfH = cssH / 2 / view.zoom;
    // modifiers (A3): the stack moves the objects in its affect lists (a group moves everything in it); Wind modifiers give their plants their
    // own wind; Stagger plays an object's keyframes later
    const MI = scene.mods?.length ? modIndex(scene) : null, fpsA = scene.anim?.fps ?? 24;
    // V6 FFD: each FFD target's matrix as it is drawn (its shapes are bent in its space) + its layers per frame (once per render)
    const SETS = scene.mods?.some((m) => m.type === "ffd" && m.p.parts) ? ffdSetIndex(scene) : null;
    const ffdW = new Map<Id, Aff>(), ffdC = new Map<string, ReturnType<typeof ffdParts>>(), ffdAt = (id: Id, t: number) => { const k = id + "|" + t; if (!ffdC.has(k)) ffdC.set(k, ffdParts(scene, id, t * fpsA)); return ffdC.get(k)!; };
    // scene-wide time / style modifiers: a Posterize / Pixelate / Colour split with an EMPTY list acts on the whole scene
    const glob = (scene.mods ?? []).filter((m) => m.on && !m.targets.length);
    const gp = glob.find((m) => m.type === "posterize"), time0 = gp ? Math.floor(time * Math.max(1, Number(gp.p.fps) || 8) + 1e-6) / Math.max(1, Number(gp.p.fps) || 8) : time;
    const gpx = glob.find((m) => m.type === "pixelate"), gch = glob.find((m) => m.type === "chroma");
    const fxRoot: Vis["fx"] = gpx || gch ? [Number(gpx?.p.size) || 0, Number(gch?.p.shift) || 0, Number(gch?.p.glitch) || 0, 7] : undefined;
    // time / style (A6): tm = this subtree's time (Posterize steps it, Echo draws earlier times), fxc = pixelate / colour split / glitch for its shapes
    const mbSet = { shutter: scene.anim?.mb?.shutter ?? 180, samples: scene.anim?.mb?.samples ?? 8 }, mbOn = !!scene.anim?.layers && mbSet.shutter > 0;
    const phCache = new Map<number, ReturnType<typeof physicsAt>>(), phAt = (t: number) => { if (!scene.mods?.length) return null; const f = Math.floor(t * fpsA + 1e-6); if (!phCache.has(f)) phCache.set(f, physicsAt(scene, f)); return phCache.get(f)!; };
    // masks + bump (phase 4): a mask source (extra.isMask) is not drawn; a shape takes its own mask or the nearest masked group's
    const maskStack: (MaskSpec | { direct: { geom: import("../core/types").Geom; world: Aff; invert?: boolean; blur?: number } })[] = [];      // direct = a shatter piece's cell / a shade crescent's cut (target space)
    // light & shadow (round 7 phase 5): inner shade crescents redraw a shape with another paint through a cut of itself (override = the
    // repainted node while that sub-walk runs); lights = the scene's shadow-throwing lights
    const override = new Map<Id, SceneNode>(), shadeNodes = new WeakMap<object, Map<string, ShapeNode>>(), srcL = lightSources(scene);
    let shadeCur: ShadeSpec | null = null, shading = false;
    const mapAuto = !!scene.mapLight?.auto;
    // real shadows (9f): which objects block light - each its own id (a group / each generator item / a shape); by kind unless set
    const castIds = new Map<string, number>(), castId = (k: string) => { let v = castIds.get(k); if (v === undefined) { v = (castIds.size % 255) + 1; castIds.set(k, v); } return v; };
    let castCur: { key: string } | null = null, castGen: Id | null = null;
    const casts = (n: SceneNode): boolean => {
      const c = (n.extra as { caster?: boolean } | undefined)?.caster; if (c !== undefined) return c;
      if (n.kind === "group") return n.gen ? CAST_KIND.test(n.gen.asset) || n.gen.asset.startsWith("u:") : n.depth > 0 && n.children.length <= 60 && !n.children.some((q) => scene.nodes[q]?.kind === "group");      // an object, not a layer
      return n.depth > 0;
    };
    let inRig = 0;
    let mapCur: { spec: MapSpec; oid: Id | null; gid?: Id; oW: Aff } | null = null;      // object maps (9d): the object whose map its shapes use (null id = a generator: each item its own)
    let tmCur: { spec: TMSpec; all: string } | null = null;      // the Text Motion block being drawn
    const meterBusy = new Set<Id>(), artBusy = new Set<Id>();      // cards: a meter drawn through its cut / an object drawn inside a token
    const belowCache = new Map<Id, Id | null>(); let order: ShapeNode[] | null = null;
    const belowOf = (id: Id, bx: number, by: number): Id | null => {      // the topmost shape drawn before this object whose box holds its base
      if (belowCache.has(id)) return belowCache.get(id)!;
      const mine = new Set<Id>(); const eat = (q: SceneNode) => { mine.add(q.id); if (q.kind === "group") q.children.forEach((c) => scene.nodes[c] && eat(scene.nodes[c])); }; if (scene.nodes[id]) eat(scene.nodes[id]);
      order ??= drawOrder(scene); const first = order.findIndex((q) => mine.has(q.id)); let hit: Id | null = null;
      for (let i = (first < 0 ? order.length : first) - 1; i >= 0 && !hit; i--) { const q = order[i]; if (mine.has(q.id) || !q.fill) continue; const g = geomBox(q.geom), W = worldAff(scene, q, false); const c = [[g.x0, g.y0], [g.x1, g.y0], [g.x1, g.y1], [g.x0, g.y1]].map(([x, y]) => affApply(W, x, y)); if (bx >= Math.min(...c.map((v) => v[0])) && bx <= Math.max(...c.map((v) => v[0])) && by - 2 >= Math.min(...c.map((v) => v[1])) && by - 2 <= Math.max(...c.map((v) => v[1]))) hit = q.id; }
      belowCache.set(id, hit); return hit;
    };
    const shattering = new Set<Id>();
    const sunAngle = (scene.lights ?? []).find((q) => q.type === "sun" && q.on)?.angle ?? -60;
    const rnd = (m: Aff): Aff => m.map((v) => Math.round(v * 1000) / 1000) as unknown as Aff;
    const itemsUnder = (W: Aff, srcId: Id): MaskItem[] => {      // W = where the shape is drawn (world, before the camera)
      const src = scene.nodes[srcId]; if (!src) return [];
      const Ni = affInv(W), list: ShapeNode[] = [];
      const eat = (q: SceneNode) => { if (q !== src && !q.visible) return; if (q.kind === "shape") list.push(q); else q.children.forEach((c) => scene.nodes[c] && eat(scene.nodes[c])); };      // hidden shapes inside the mask (a view hides them) do not cut
      eat(src);
      return list.map((q) => ({ geom: q.geom, fill: q.fill, rel: rnd(affMul(Ni, worldAff(scene, q, false))) }));
    };
    let shadowing: CastSpec | null = null; const burnBusy = new Set<Id>();
    const baseCache = new Map<Id, [number, number]>(), baseOf = (id: Id): [number, number] => {      // the bottom middle of an object (world)
      let b = baseCache.get(id); if (b) return b;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      const eat = (q: SceneNode) => { if (q.kind === "group") { q.children.forEach((c) => scene.nodes[c] && eat(scene.nodes[c])); return; } const g = geomBox(q.geom), W = worldAff(scene, q, false); for (const [x, y] of [[g.x0, g.y0], [g.x1, g.y0], [g.x1, g.y1], [g.x0, g.y1]]) { const pt = affApply(W, x, y); x0 = Math.min(x0, pt[0]); x1 = Math.max(x1, pt[0]); y0 = Math.min(y0, pt[1]); y1 = Math.max(y1, pt[1]); } };
      eat(scene.nodes[id]); b = x1 > x0 ? [(x0 + x1) / 2, y1] : [0, 0]; baseCache.set(id, b); boxCache.set(id, x1 > x0 ? [x0, y0, x1, y1] : [0, 0, 0, 0]); return b;
    }, boxCache = new Map<Id, [number, number, number, number]>(), boxOf = (id: Id) => { baseOf(id); return boxCache.get(id)!; };      // its world box (x0, y0, x1, y1)
    // a callout's arrow + head, from the label's edge to its target (drawn on over its frames, fading with the block's out)
    const drawCallout = (gid: Id, spec: TMSpec, c: Callout, L: Aff, op: number, depth: number, tm: number) => {
      const A = c.arrow; if (A.style === "none" && A.head === "none") return;
      const f = tm * fpsA, bx = tmBox(spec), sc = affScale(L), [cx, cy] = affApply(L, 0, 0), T = tmTimes(spec.anim, bx.n);
      let fade = f < spec.anim.at ? 0 : 1; if (f >= T.outStart) fade *= 1 - Math.max(0, Math.min(1, (f - T.outStart) / Math.max(1, T.end - T.outStart)));
      const p = Math.max(0, Math.min(1, A.dur > 0 ? (f - spec.anim.at - A.delay) / A.dur : f - spec.anim.at - A.delay >= 0 ? 1 : 0));
      if (fade <= 0 || p <= 0) return;
      let tgt: [number, number] = [c.px, c.py];
      if (c.target && scene.nodes[c.target]) {      // an object: its box (auto = the point of its box facing the label)
        const ctr = anchorOf(scene, c.target, "center"), top = anchorOf(scene, c.target, "top"), lft = anchorOf(scene, c.target, "left");
        if (ctr && top && lft) tgt = c.side === "center" ? ctr : c.side === "top" || c.side === "bottom" || c.side === "left" || c.side === "right" ? anchorOf(scene, c.target, c.side)! : boxEdge(ctr[0], ctr[1], ctr[0] - lft[0], ctr[1] - top[1], cx, cy, 0);
      }
      const start = boxEdge(cx, cy, (bx.w / 2) * sc, (bx.h / 2) * sc, tgt[0], tgt[1], A.gap * 0.5), dx = tgt[0] - start[0], dy = tgt[1] - start[1], Lx = Math.hypot(dx, dy) || 1;
      const end: [number, number] = A.head === "pin" ? tgt : [tgt[0] - (dx / Lx) * A.gap, tgt[1] - (dy / Lx) * A.gap];
      const pts = A.style === "none" ? [] : trimPoints(arrowPoints(start, end, A.style, A.bend, gid.length * 7 + gid.charCodeAt(gid.length - 1)), p);
      const mk = (id: string, geom: ShapeNode["geom"], stroke: ShapeNode["stroke"], fill: ShapeNode["fill"]): ShapeNode => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: true, opacity: 1, depth, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom, fill, stroke } as ShapeNode);
      const I: Aff = [1, 0, 0, 1, 0, 0], items: ShapeNode[] = [];
      if (pts.length > 1) { const d = polyD(pts); if (A.outline) items.push(mk(gid + "~ao", { type: "path", d }, { color: A.outline, width: A.width + 5 }, null)); items.push(mk(gid + "~a", { type: "path", d }, { color: A.color, width: A.width }, null)); }
      if (p >= 0.98 || A.head === "pin") {
        const last = pts.length > 1 ? pts[pts.length - 1] : end, prev = pts.length > 1 ? pts[pts.length - 2] : start, h = headGeom(A.head, A.head === "pin" ? tgt : last, last[0] - prev[0], last[1] - prev[1], A.headSize * (A.head === "pin" ? Math.min(1, p * 1.6) : 1));
        if (h) { if (A.outline) items.push(mk(gid + "~ho", h.geom, { color: A.outline, width: (h.filled ? 4 : A.width + 5) }, h.filled ? { type: "solid", color: A.outline } : null)); items.push(mk(gid + "~h", h.geom, h.filled ? null : { color: A.color, width: A.width }, h.filled ? { type: "solid", color: A.color } : null)); }
      }
      for (const it of items) { override.set(it.id, it); walk([it.id], I, op * fade, null, 0, [], false, tm, undefined, false); override.delete(it.id); }
    };
    // a custom caster outline (9c): another (hidden) shape casts for the object, moved along with it
    const casterOf = (cs: CastSpec, wdx: number, wdy: number): { ids: Id[]; P: Aff } | null => {
      if (cs.caster !== "custom" || !cs.casterId) return null;
      const cn = scene.nodes[cs.casterId]; if (!cn) return null;
      const pp = cn.parent && scene.nodes[cn.parent] ? worldAff(scene, scene.nodes[cn.parent], false) : ([1, 0, 0, 1, 0, 0] as Aff);
      return { ids: [cn.id], P: affMul([1, 0, 0, 1, wdx, wdy], pp) };
    };
    // blob shadows (9c): a soft ellipse under the object - or under each item of a generator - turned / stretched away from the sun
    // (longer when it is low) or the nearest lamp; side view = flat on the ground at the base, top view = under its middle
    const blobCast = (id: Id, cs: CastSpec, wdx: number, wdy: number, op: number, sunOn: boolean) => {
      const n = scene.nodes[id]; if (!n) return;
      const boxes: [number, number, number, number][] = [];
      if (n.kind === "group" && n.gen) {      // one blob per generator item (its parts share an index)
        const by = new Map<number, [number, number, number, number]>();
        for (const c of n.children) { const q = scene.nodes[c]; if (!q || q.kind !== "shape" || !q.visible || /cast shadow$/.test(q.name)) continue; const b = boxOf(c), gi = q.gi ?? -1, o = by.get(gi); by.set(gi, o ? [Math.min(o[0], b[0]), Math.min(o[1], b[1]), Math.max(o[2], b[2]), Math.max(o[3], b[3])] : [...b]); }
        boxes.push(...by.values());
      } else boxes.push(boxOf(id));
      const top = scene.shadowView === "top", onto = cs.onto === "@below" ? undefined : cs.onto, base = cs.opacity ?? 0.45;
      boxes.forEach((b0, i) => {
        const b: [number, number, number, number] = [b0[0] + wdx, b0[1] + wdy, b0[2] + wdx, b0[3] + wdy], cx = (b[0] + b[2]) / 2, cy = top ? (b[1] + b[3]) / 2 : b[3];
        let away: [number, number] | null = null, stretch = 1, a = 1;
        if (sunOn) { const dx = cx - sunSt!.x, dy = cy - sunSt!.y, l = Math.hypot(dx, dy) || 1; away = [dx / l, dy / l]; stretch = sunStretch(sunSt!.elev); a = Math.max(0.15, sunSt!.shadowOp); }
        else if (cs.lights !== false) { const q = mainLight(cx, cy, srcL); if (q) { const dx = cx - q.x, dy = cy - q.y, l = Math.hypot(dx, dy) || 1; away = [dx / l, dy / l]; stretch = 1 + Math.min(2, l / Math.max(1, q.r) * 2.5); } }
        const bl = blobShape(b[0], b[1], b[2], b[3], away, stretch, top), bid = id + "~blob" + i;
        const bn: ShapeNode = { id: bid, kind: "shape", name: bid, parent: null, visible: true, locked: true, opacity: 1, depth: n.depth, t: { x: bl.cx, y: bl.cy, rot: (bl.rot * 180) / Math.PI, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: bl.rx, ry: bl.ry }, fill: { type: "solid", color: "#000000" }, stroke: null };
        override.set(bid, bn); shadowing = { ...cs, blur: cs.blur ?? Math.max(4, Math.min(bl.rx, bl.ry) * 0.6), onto }; walk([bid], [1, 0, 0, 1, 0, 0], op * base * a, null, 0, [], false, time0, fxRoot, false); shadowing = null; override.delete(bid);
      });
    };
    // top view cast shadows (round 9): the object (or a footprint) drawn again pushed AWAY from each light - copies scaled about the light
    // from 1 to f (they join into one shadow, darker at the object, blurrier toward the tip) - or, with the sun / no lamp, slid along the
    // sun's direction. B = its base now, wdx / wdy = how far modifiers / physics moved it.
    const topCast = (id: Id, cs: CastSpec, B: [number, number], wdx: number, wdy: number, parent: Aff, op: number, wctx: WindMod | null, dfr: number, dctx: DefCtx[], tm0: number, fxc: Vis["fx"], sunOn: boolean, sharp: boolean, soft: number) => {
      const bx = boxOf(id), w = bx[2] - bx[0], h = bx[3] - bx[1], cx = (bx[0] + bx[2]) / 2 + wdx, cy = (bx[1] + bx[3]) / 2 + wdy;
      const H = cs.height ?? Math.max(10, Math.min(w, h) * 0.6), feet = cs.caster === "feet", span = Math.max(w, h);
      const onto = cs.onto === "@below" ? belowOf(id, B[0], B[1]) ?? undefined : cs.onto;
      let ids = [id], P = parent;
      const cc = casterOf(cs, wdx, wdy); if (cc) { ids = cc.ids; P = cc.P; }
      else if (feet) {      // only a small footprint casts (characters seen from above): an ellipse under its middle
        const fid = id + "~feet", fn: ShapeNode = { id: fid, kind: "shape", name: fid, parent: null, visible: true, locked: true, opacity: 1, depth: scene.nodes[id]?.depth ?? 1, t: { x: cx, y: cy, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: Math.max(4, w * 0.28), ry: Math.max(3, Math.min(w, h) * 0.16) }, fill: { type: "solid", color: "#000000" }, stroke: null };
        override.set(fid, fn); ids = [fid]; P = [1, 0, 0, 1, 0, 0];
      }
      const own = !feet && !cc, draw = (M: Aff, a: number, blur: number, color?: string) => { shadowing = { ...cs, blur, onto, ...(color ? { color } : {}) }; walk(ids, affMul(M, P), a, own ? wctx : null, dfr, own ? dctx : [], false, tm0, fxc, false); shadowing = null; };
      // copies overlap near the object: each a little, together the full strength (the ones near the object count more: darkest at the
      // object, fading to the tip); enough copies that they never show as stripes
      const base = cs.opacity ?? 0.45, per = (tot: number, N: number) => 1 - Math.pow(1 - Math.min(0.95, tot), 2.2 / N), count = (reach: number) => Math.max(8, Math.min(48, Math.ceil(reach / Math.max(4, span * 0.08))));
      const lamps = cs.lights !== false && !sunOn ? topShadows(srcL, cx, cy, H, { blur: soft, sharp, own: !!cs.own }) : [];
      if (lamps.length) for (const q of lamps) {
        const tot = (q.color ? 0.45 : base) * q.op;
        const N = count((q.f - 1) * Math.hypot(cx - q.x, cy - q.y));      // how far the tip travels
        for (let i = 1; i <= N; i++) { const f = 1 + ((q.f - 1) * i) / N; draw([f, 0, 0, f, q.x * (1 - f), q.y * (1 - f)], op * per(tot, N) * (1.7 - (1.4 * i) / N), q.blur * (0.25 + (0.75 * i) / N), q.color); }
      }
      else {      // the sun (its angle + length), else the key light's angle, else the set direction: a straight slide away from it
        let dx: number, dy: number, len: number, tot = base, blur = sharp ? 0 : soft;
        if (sunOn) { const v = lightDir(scene, cx, cy, sunSt, []), aim = shadowAim(sunSt!, cx, fw, fh); dx = -v[0]; dy = -v[1]; len = H * Math.max(0.3, aim.length) * 1.4; tot = base * sunSt!.shadowOp / 0.45; }
        else if (scene.lights?.some((q) => q.on && q.type === "sun") && cs.lights !== false) { const v = lightDir(scene, cx, cy, null, []); dx = -v[0]; dy = -v[1]; len = H * 1.2; }
        else { const a = ((cs.angle ?? 30) * Math.PI) / 180; dx = Math.cos(a); dy = Math.sin(a); len = H * (cs.length ?? 0.8) * 1.5; }
        const N = count(len);
        for (let i = 1; i <= N; i++) draw([1, 0, 0, 1, (dx * len * i) / N, (dy * len * i) / N], op * per(tot, N) * (1.7 - (1.4 * i) / N), blur * (0.3 + (0.7 * i) / N));
      }
      if (feet) override.delete(id + "~feet");
    };
    const walk = (ids: Id[], parent: Aff, op: number, wctx: WindMod | null = null, dfr = 0, dctx: DefCtx[] = [], repOn = true, tm0 = time0, fxc: Vis["fx"] = fxRoot, echoOn = true) => {
      for (const id of ids) {
        let nd = override.get(id) ?? scene.nodes[id];
        if (!nd || !nd.visible || hidden?.has(id)) continue;
        const burn = burnBusy.has(id) ? undefined : burnOf(nd);
        if (burn) {      // burns away (core/fxBurn.ts): what it draws is painted apart and comes back eaten by its map
          const a = burnAmt(burn, scene.anim?.tracks[id], tm0 * fpsA); if (a >= 1) continue;
          if (a > 0) { burnBusy.add(id); const i0 = vis.length, B: BurnDraw = { id, n: nd, m: affMul(nodeCam(scene, nd, cam), affMul(parent, affOf(nd.t))), a }; walk([id], parent, shadowing ? op * (1 - a) : op, wctx, dfr, dctx, repOn, tm0, fxc, echoOn); burnBusy.delete(id); if (!shadowing) for (let i = i0; i < vis.length; i++) { const v = vis[i]; if (v.shw) v.o *= 1 - a; else if (v.em === undefined) v.bn = B; } continue; }
        }
        if ((nd.extra as { isMask?: boolean } | undefined)?.isMask) continue;      // a mask source is not drawn itself
        if ((nd.extra as { isCaster?: boolean } | undefined)?.isCaster && !shadowing) continue;      // a caster outline (9c) only casts
        const dk = !shadowing ? (nd.extra as { day?: DayKey[] } | undefined)?.day : undefined;
        if (dk && dk.length > 1 && nd.kind === "shape" && nd.geom.type === "path" && sunSt) {      // a day-shaped shadow (9c): its outline at the sun's hour (while it is not being reshaped), fading at night
          const g0 = nd.geom, d = dk.some((q) => q.d === g0.d) ? dayShadowAt(dk, scene.sun?.time ?? 12) : null;
          nd = { ...nd, ...(d && d !== g0.d ? { geom: { ...g0, d } } : {}), opacity: nd.opacity * Math.max(0.05, sunSt.shadowOp) } as typeof nd;
        }
        const shm = !shattering.has(id) ? MI?.get(id)?.find((x) => x.m.type === "shatter") : undefined;
        if (shm) {      // Shatter (phase 5): from its frame on, the object is drawn as pieces - each the whole object clipped to its cell, moved / turned / faded
          const pcs = shatterPieces(targetBox(scene, id), shm.m.p, Math.round(tm0 * fpsA), fpsA, worldAff(scene, nd, false));
          if (pcs) {
            const Tn = affOf(nd.t), Ti = affInv(Tn); shattering.add(id);
            for (const pc of pcs) {
              if (pc.op <= 0) continue;
              const Pi = affMul(affMul(affMul(parent, Tn), pc.T), Ti), d = "M " + pc.cell.map((q) => q[0].toFixed(2) + " " + q[1].toFixed(2)).join(" L ") + " Z";
              maskStack.push({ direct: { geom: { type: "path", d }, world: affMul(Pi, Tn) } });
              walk([id], Pi, op * pc.op, wctx, dfr, dctx, repOn, tm0, fxc, echoOn);
              maskStack.pop();
            }
            shattering.delete(id); continue;
          }
        }
        const cs = !shadowing && !shading && echoOn ? (nd.extra as { cast?: CastSpec } | undefined)?.cast : undefined;
        if (cs && cs.on !== false) {      // a cast shadow for ANY object: the object again, flat colour, laid on the ground from its base
          // where the object IS now: keys are in the pose already; modifiers + physics move it on top (round 9: the shadow used to stay at the start)
          const ml0 = MI?.get(id), e0 = ml0 ? effectOf(scene, id, ml0, tm0) : null, p0 = phAt(tm0)?.get(id), mdx = (e0?.dx ?? 0) + (p0?.dx ?? 0), mdy = (e0?.dy ?? 0) + (p0?.dy ?? 0);
          const wdx = parent[0] * mdx + parent[2] * mdy, wdy = parent[1] * mdx + parent[3] * mdy, B0 = baseOf(id), B: [number, number] = [B0[0] + wdx, B0[1] + wdy];
          const sunOn = !!sunSt && cs.sun !== false, sharp = cs.kind === "sharp", soft = cs.blur ?? 6;
          if (cs.style === "blob") blobCast(id, cs, wdx, wdy, op, sunOn);
          else if (scene.shadowView === "top") { topCast(id, cs, B, wdx, wdy, parent, op, wctx, dfr, dctx, tm0, fxc, sunOn, sharp, soft); }
          else {
          // the sun, else one far + near shadow per nearby light (pointing away from it), else the set direction
          const aims: Aim[] = sunOn ? [{ ...shadowAim(sunSt!, B[0], fw, fh), blur: sharp ? 0 : soft, op: sunSt!.shadowOp }]
            : cs.lights !== false && srcL.length ? lightShadows(srcL, B[0], B[1], { blur: soft, sharp, own: !!cs.own }) : [];
          if (!aims.length && !(cs.lights !== false && srcL.length && !sunOn)) aims.push({ angle: cs.angle ?? 30, length: cs.length ?? 0.8, blur: sharp ? 0 : soft, op: 1 });
          const onto = cs.onto === "@below" ? belowOf(id, B[0], B[1]) ?? undefined : cs.onto;
          for (const aim of aims) {
            const a = (aim.angle * Math.PI) / 180, cx = Math.cos(a) * aim.length, sy = Math.sin(a) * 0.5, ky = aim.length * (Math.abs(sy) < 0.08 ? (sy < 0 ? -0.08 : 0.08) : sy);
            const SHM: Aff = [1, 0, -cx, -ky, cx * B[1], B[1] * (1 + ky)];
            const cc = casterOf(cs, wdx, wdy);
            shadowing = { ...cs, blur: aim.blur, onto, ...(aim.color ? { color: aim.color } : {}) }; walk(cc ? cc.ids : [id], affMul(SHM, cc ? cc.P : parent), op * (aim.color ? 0.45 : cs.opacity ?? 0.45) * aim.op, cc ? null : wctx, dfr, cc ? [] : dctx, false, tm0, fxc, false); shadowing = null;
          }
          }
        }
        const ml = MI?.get(id);
        let tm = tm0; const po = ml?.find((x) => x.m.type === "posterize"); if (po) { const pf = Math.max(1, Number(po.m.p.fps) || 8); tm = Math.floor(tm * pf + 1e-6) / pf; }      // stepped animation (8 / 12 fps look)
        const fz = ml?.find((x) => x.m.type === "freeze"); if (fz) tm = freezeTime(tm, fz.m.p, fpsA);      // Time freeze: its clock stops (keys, modifiers, physics)
        if (echoOn && mbOn && scene.anim?.layers?.[id]?.mb) {      // motion blur (layer switch): the layer drawn at several moments inside the shutter, centred on now
          const N = Math.max(2, Math.min(32, Math.round(mbSet.samples))), span = Math.max(0, Math.min(720, mbSet.shutter)) / 360 / fpsA, a = Math.min(1, 2.2 / N);
          for (let k = 0; k < N; k++) walk([id], parent, op * a, wctx, dfr, dctx, repOn, Math.max(0, tm + ((k + 0.5) / N - 0.5) * span), fxc, false);
          continue;
        }
        const ec = echoOn ? ml?.find((x) => x.m.type === "echo") : undefined;
        if (ec) {      // Echo / motion trail: the object as it was a few frames ago, fainter each time (drawn behind it)
          const n = Math.max(1, Math.min(20, Math.round(Number(ec.m.p.count) || 4))), dly = (Number(ec.m.p.delay) || 2) / fpsA, dec = Number(ec.m.p.decay ?? 0.5);
          for (let k = n; k >= 1; k--) walk([id], parent, op * Math.pow(dec, k), wctx, dfr, dctx, repOn, Math.max(0, tm - k * dly), fxc, false);
        }
        const fm = ml?.filter((x) => x.m.type === "pixelate" || x.m.type === "chroma"); let fx = fxc;
        if (fm?.length) { fx = [fxc?.[0] ?? 0, fxc?.[1] ?? 0, fxc?.[2] ?? 0, fxc?.[3] ?? 0]; for (const x of fm) { if (x.m.type === "pixelate") fx[0] = Math.max(fx[0], Number(x.m.p.size) || 0); else { fx[1] += Number(x.m.p.shift) || 0; fx[2] = Math.max(fx[2], (Number(x.m.p.glitch) || 0) * (1 + Math.sin(tm * (Number(x.m.p.rate) || 1) * 6.283) * 0.5 * (x.m.p.pulse ? 1 : 0))); fx[3] = seedOf(id) * 100; } } }
        const rep = repOn ? ml?.find((x) => x.m.type === "repeater") : undefined;
        if (rep) {      // Repeater (A5): copies behind the object, each moved / turned / scaled / faded a step more
          const q = rep.m.p, cnt = Math.max(1, Math.min(60, Math.round(Number(q.count) || 1))), px = nd.t.x, py = nd.t.y;
          for (let k = cnt - 1; k >= 1; k--) {
            const sc = Math.pow(Number(q.scale) || 1, k), a = ((Number(q.rot) || 0) * k * Math.PI) / 180, co = Math.cos(a) * sc, si = Math.sin(a) * sc, tx = px + (Number(q.dx) || 0) * k, ty = py + (Number(q.dy) || 0) * k;
            const T: Aff = [co, si, -si, co, tx - (co * px - si * py), ty - (si * px + co * py)];
            const fo = Math.max(0, 1 - (Number(q.fade) || 0) * k); if (fo > 0) walk([id], affMul(parent, T), op * fo, wctx, dfr, dctx, false, tm, fx, false);
          }
        }
        const dl = ml?.filter((x) => DEFORM.includes(x.m.type)); let dc = dl?.length ? [...dctx, ...dl.map((x) => ({ m: x.m, target: id, i: x.i }))] : dctx;
        const inSet = SETS?.get(id);      // FFD part set: this part is bent by the lattice of the part the set rides on (that part's space, moving with its bone)
        if (inSet) for (const m of inSet) { const a = m.targets[0], A = scene.nodes[a]; if (!A) continue; if (!ffdW.has(a)) { const q = nd.parent ? scene.nodes[nd.parent] : null; ffdW.set(a, A.parent === nd.parent ? affMul(parent, affOf(A.t)) : affMul(affMul(parent, q ? affInv(worldAff(scene, q, false)) : [1, 0, 0, 1, 0, 0]), worldAff(scene, A, false))); }      // (a piece deeper in another part: hair drawn in the head)
          if (ffdW.has(a)) dc = [...dc, { m, target: a, i: 0 }]; }
        const eff = ml ? effectOf(scene, id, ml, tm) : null;
        const df = dfr + (eff?.df ?? 0);
        if ((df || Math.abs(tm - time) > 1e-9) && scene.anim?.tracks[id]) nd = poseNode(scene, nd, tm * fpsA + df) as typeof nd;      // staggered / stepped / echoed: its keys at its own time
        const ph = phAt(tm)?.get(id);
        const t = eff || ph ? { k: nd.t.k, z: nd.t.z, x: nd.t.x + (eff?.dx ?? 0) + (ph?.dx ?? 0), y: nd.t.y + (eff?.dy ?? 0) + (ph?.dy ?? 0), rot: nd.t.rot + (eff?.drot ?? 0) + (ph?.drot ?? 0), sx: nd.t.sx * (1 + (eff?.ds ?? 0)) * (eff?.sx ?? 1), sy: nd.t.sy * (1 + (eff?.ds ?? 0)) * (eff?.sy ?? 1) } : nd.t;
        let local = affMul(parent, affOf(t));
        if (dl?.some((x) => x.m.type === "ffd" || x.m.type === "bones")) ffdW.set(id, local);
        let o = op * nd.opacity * (eff?.op ?? 1);
        const tmu = tmCur && nd.kind === "shape" ? (nd.extra as { tmu?: TMU } | undefined)?.tmu : undefined;
        if (tmu && tmCur && nd.kind === "shape") {      // Text Motion: this letter / word / line's state now (moves about its own centre, fades, blurs, counts / scrambles)
          const g0 = nd.geom as Extract<ShapeNode["geom"], { type: "text" }>, q = tmu.layer === "plate" ? tmPlateState(tmCur.spec.anim, tmu.n, tm * fpsA) : tmState(tmCur.spec.anim, tmu, tm * fpsA, fpsA, g0.size, tmCur.all);
          if (q.dx || q.dy || q.rot || q.sx !== 1 || q.sy !== 1) local = affMul(parent, affOf({ k: t.k, x: t.x + q.dx, y: t.y + q.dy, rot: t.rot + q.rot, sx: t.sx * q.sx, sy: t.sy * q.sy }));
          o *= q.op;
          const bl = Math.round(q.blur / 2) * 2, txt = q.text !== undefined && g0.type === "text" && q.text !== g0.text ? q.text : undefined, hic = q.hi && tmu.layer === "face" ? q.hi : undefined;
          if (bl > 0 || txt !== undefined || hic) {      // a changed copy, reused frame to frame (stable raster keys)
            const ck = bl + "|" + (txt ?? "") + "|" + (hic ?? ""), base = nd; let m = tmNodes.get(base); if (!m) { m = new Map(); tmNodes.set(base, m); }
            let v = m.get(ck); if (!v) { v = { ...base, ...(bl > 0 ? { blur: (base.blur ?? 0) + bl } : {}), ...(txt !== undefined ? { geom: { ...g0, text: txt } } : {}), ...(hic ? { fill: { type: "solid", color: hic } } : {}) } as ShapeNode; if (m.size > 200) m.clear(); m.set(ck, v); }
            nd = v;
          }
        }
        const sh0 = sunSt && scene.sun?.shadows !== false ? (nd.extra as { sh?: [number, number, number] } | undefined)?.sh : undefined;
        if (sh0) { const aim = shadowAim(sunSt!, affApply(local, 0, 0)[0], fw, fh); local = affMul(local, shadowXform(sh0[0], sh0[1], sh0[2], aim.angle, aim.length)); o *= sunSt!.shadowOp; }      // cast shadows follow the sun
        const wc = eff?.wind ?? wctx;
        if (nd.kind === "group" && sunSt && nd.gen?.asset === "moon" && nd.children.length) {      // Sun & time: the drawn sun / moon travels with the sun
          const c0 = scene.nodes[nd.children[0]]; if (c0) local = affMul(parent, affMul([1, 0, 0, 1, sunSt.x - c0.t.x, sunSt.y - c0.t.y], affOf(t)));
        }
        const apA = appearOf(nd) ?? (nd.kind === "group" ? (() => { const cs0 = cardOf(nd); return cs0 ? cardAnim(cs0.anim) : null; })() : null);
        if (apA) {      // appears / leaves on its own (card parts one after another, the card itself)
          const q = tmState(apA, { i: 0, n: 1, layer: "face" }, tm * fpsA, fpsA, 120);
          if (q.dx || q.dy || q.rot || q.sx !== 1 || q.sy !== 1) local = affMul(parent, affOf({ k: t.k, x: t.x + q.dx, y: t.y + q.dy, rot: t.rot + q.rot, sx: t.sx * q.sx, sy: t.sy * q.sy }));
          o *= q.op; if (o <= 0) continue;
        }
        const cu = nd.kind === "shape" ? (nd.extra as { cardu?: { role: string; w?: number; values?: { f: number; v: number }[]; fmt?: "%" | "value" | "none"; max?: number; ref?: Id; r?: number } } | undefined)?.cardu : undefined;
        if (cu?.role === "meterFill" && !meterBusy.has(id) && nd.kind === "shape") {      // a meter: the full bar, cut to its value now
          const v = Math.max(0, Math.min(1, meterAt(cu.values ?? [], tm * fpsA))), W = cu.w ?? 100; if (v <= 0.001) continue;
          const g0 = geomBox(nd.geom), hh = (g0.y1 - g0.y0) * 3;
          maskStack.push({ direct: { geom: { type: "rect", w: Math.round(v * W * 2) / 2, h: hh }, world: affMul(local, [1, 0, 0, 1, -W / 2 + (v * W) / 2, 0]) } });
          meterBusy.add(id); walk([id], parent, op, wctx, dfr, dctx, repOn, tm0, fxc, echoOn); meterBusy.delete(id); maskStack.pop(); continue;
        }
        if (cu?.role === "meterText" && nd.kind === "shape" && nd.geom.type === "text") {      // the meter's number now
          const txt = meterLabel(Math.max(0, Math.min(1, meterAt(cu.values ?? [], tm * fpsA))), cu.fmt ?? "%", cu.max ?? 100), base = nd; let m = tmNodes.get(base); if (!m) { m = new Map(); tmNodes.set(base, m); }
          let v = m.get(txt); if (!v) { v = { ...base, geom: { ...base.geom, text: txt } } as ShapeNode; if (m.size > 300) m.clear(); m.set(txt, v); } nd = v;
        }
        const dOn = nd.kind === "shape" ? drawOnOf(nd) : null;
        if (dOn && nd.kind === "shape") {      // draw-on: the outline grows from its start over its frames (routes, underlines)
          const pr = Math.max(0, Math.min(1, dOn.dur > 0 ? (tm * fpsA - dOn.at) / dOn.dur : tm * fpsA >= dOn.at ? 1 : 0));
          if (pr <= 0) continue;
          if (pr < 1) { const ck = "d" + Math.round(pr * 200), base = nd; let m = tmNodes.get(base); if (!m) { m = new Map(); tmNodes.set(base, m); } let v = m.get(ck); if (!v) { v = { ...base, geom: drawOnGeom(base, pr), fill: null } as ShapeNode; if (m.size > 240) m.clear(); m.set(ck, v); } nd = v; }
        }
        // shader effects (VFX): the effect's passes go behind / in front of the carrier's own art (a carrier-only shape is not drawn itself)
        const sx = !shadowing && !shading && echoOn && o > 0 ? sfxOf(nd) : undefined, sxMark = (front: boolean) => { if (sx?.passes.some((q) => !!q.front === front)) { count++; vis.push({ nd: nd as ShapeNode, m: local, o, c: "", k: 1, key: "", seed: 0, sx: { front, t: tm } }); } };
        if (sx) { sxMark(false); if (sx.hide) { sxMark(true); continue; } }
        if (nd.kind === "group") {
          const co = (nd.extra as { tm?: TMSpec } | undefined)?.tm?.callout;
          if (co && !shadowing) drawCallout(nd.id, (nd.extra as { tm: TMSpec }).tm, co, local, o, nd.depth, tm);      // the arrow / pin (behind the label)
          const gm = (nd.extra as { mask?: MaskSpec } | undefined)?.mask, gs = (nd.extra as { shade?: ShadeSpec } | undefined)?.shade, prev = shadeCur, tms = (nd.extra as { tm?: TMSpec } | undefined)?.tm, prevTm = tmCur;
          if (tms) tmCur = { spec: tms, all: tmDisplay(tms) };      // a Text Motion block: its shapes animate per unit
          const prevCast = castCur, prevGen = castGen;
          if (!castCur && !castGen && !shadowing && !shading) { if (nd.gen) { if (casts(nd)) castGen = nd.id; } else if (casts(nd) && nd.children.length) castCur = { key: nd.id }; }
          const isRig = !!(nd.extra as { rig?: unknown } | undefined)?.rig; if (isRig) inRig++;      // a character: no object maps (one map of the standing body lay wrong on a moving one: dark and white patches)
          const prevMap = mapCur, gms = inRig ? null : specFor(nd, mapAuto, MI?.get(nd.id));
          if (gms) mapCur = { spec: gms, oid: nd.gen ? null : nd.id, gid: nd.id, oW: affMul(nodeCam(scene, nd, cam), local) };
          if (gm) maskStack.push(gm); if (gs && gs.on !== false) shadeCur = gs;      // a group's inner shade: every shape in it
          walk(zSorted(scene, nd.children), local, o, wc, df, dc, true, tm, fx, echoOn); if (gm) maskStack.pop(); shadeCur = prev; tmCur = prevTm; mapCur = prevMap; castCur = prevCast; castGen = prevGen; if (isRig) inRig--; if (sx) sxMark(true); continue;
        }
        if (emitOf(nd)) { if (!shadowing && !shading && o > 0) { count++; vis.push({ nd, m: local, o, c: "", k: 1, key: "", seed: 0, em: tm }); } continue; }      // VFX (F1): an emitter draws its particles here, in its place in the layers
        const fdc = dc.length ? dc.filter((c) => c.m.type === "ffd" || c.m.type === "bones") : dc, odc = fdc.length ? dc.filter((c) => c.m.type !== "ffd" && c.m.type !== "bones") : dc;
        if (odc.length) { const r = deformCached(scene, nd, odc, tm); if (r) nd = r; }      // deformers / stroke modifiers reshape the outline
        if (fdc.length) {      // V6 FFD: the bitmap is drawn on a mesh bent by the lattice (on top of the bones' warp) - nothing re-rasterised
          let w: Warp | undefined = nd.warp; const done = new Set<Id>();
          for (const c of fdc) { if (done.has(c.target)) continue; done.add(c.target); const P = ffdAt(c.target, tm), TW = ffdW.get(c.target); if (!P || !TW) continue;
            const M = affMul(affInv(TW), local); const fb = P.fb ? layerSkin(scene, c.target, nd.id, nd.extra, P.fb) : null;      // a bone character's layer: only its own bones (P2); a Character Mask part: only its bone
            w = { kind: "cage", ...(w ? { base: w } : {}), M, Mi: affInv(M), B: [P.B.x0, P.B.y0, P.B.x1, P.B.y1], ls: P.ls, ...(fb ? { fb } : {}) }; }
          if (w !== nd.warp) nd = { ...nd, warp: w };
        }
        if (shadowing) { const sb = shadowing.blur ?? 6; nd = { ...nd, fill: nd.fill ? { type: "solid", color: shadowing.color ?? "#0a1420" } : null, stroke: nd.stroke ? { ...nd.stroke, color: shadowing.color ?? "#0a1420" } : null, glow: undefined, water: undefined, ...(sb > 0 ? { blur: (nd.blur ?? 0) + sb } : {}), extra: undefined } as ShapeNode; }
        count++;
        if (o <= 0) continue;
        const b = geomBox(nd.geom);
        // motion (Stage 2): pure functions of tm; parts of one generated item share a seed so they move together
        let seed = 0, sw: Vis["sw"], bendPad = 0;
        const sc0 = affScale(local);      // size before motion: flicker / scale changes must not pick a new raster size
        if (nd.motion) {
          seed = seedOf((nd.motion.find((q) => q.type === "sway") as { seedId?: string } | undefined)?.seedId ?? (nd.gi !== undefined && nd.parent ? nd.parent + ":" + nd.gi : nd.id));      // a face on a plant: the plant's seed (bends with it)
          for (const mo of nd.motion) {
            if (mo.type === "twinkle") o *= twinkle(tm, mo.amount, mo.speed, seed);
            else if (mo.type === "bob") local[5] += bob(tm, mo.height, mo.speed, seed);
            else if (mo.type === "rise") { const H = Math.max(1, mo.height), pp = (((tm * mo.speed) / H + seed + (mo.phase ?? 0)) % 1 + 1) % 1; local[5] -= pp * H; local[4] += Math.sin(tm * 1.7 + seed * 6.283 + (mo.phase ?? 0) * 9) * H * 0.06; o *= Math.sin(pp * Math.PI); }
            else if (mo.type === "flicker") { const ph = (mo.phase ?? 0) * 7.1, sy = 1 + mo.amount * (noise1(tm * mo.speed * 3 + seed * 13 + ph) - 0.5) * 0.9, sx = 1 - (sy - 1) * 0.6, ry = mo.root ?? b.y1; local = affMul(local, [sx, 0, 0, sy, 0, ry - sy * ry]); o *= 0.86 + 0.14 * noise1(tm * mo.speed * 5 + seed * 7 + ph + 40); }
            else if (mo.type === "drift" && mo.speed) { const half = (b.x1 - b.x0) / 2 * affScale(local), cx = affApply(local, (b.x0 + b.x1) / 2, 0)[0]; local[4] += drift(cx, tm, mo.speed, -half, fw + half) - cx; }
          }
        }
        const m = affMul(nodeCam(scene, nd, cam), local);
        if (nd.kind === "shape" && /(light cone|light pool|lamp glass)$/.test(nd.name)) { const lg = lampGlow(nd); if (lg !== 1) { o *= /lamp glass$/.test(nd.name) ? Math.min(1, 0.4 + 0.6 * lg) : Math.min(1, lg); if (o <= 0.002) continue; } }      // E6 lamp brightness
        // a Wind modifier bends ANY object in its list (from the bottom of its box); plants keep their own sway settings
        const sway = (nd.motion?.find((q) => q.type === "sway") as Extract<NonNullable<ShapeNode["motion"]>[number], { type: "sway" }> | undefined) ?? (wc && wc.objBend > 0 ? { type: "sway" as const, strength: wc.objBend, stiffness: wc.objStiff, flutter: 0.3 } : undefined);
        const wnd = wc?.w ?? wind, gxy = sway && sway.strength > 0 && gusts.length && !nd.warp ? affApply(local, 0, sway.root ?? b.y1) : null, gx = gxy ? gustAt(gusts, gxy[0], gxy[1]) : 0;      // E6: a mouse gust passing it
        if (sway && sway.strength > 0 && (wnd.strength > 0 || gx) && !nd.warp) {
          const ry = sway.root ?? b.y1, hl = sway.h ?? b.y1 - b.y0, sc = affScale(m), [rx, rwy] = affApply(m, 0, ry), hw = hl * sc;
          const bend = swayBend(wnd, rx, tm, hl * affScale(local), sway.strength, sway.stiffness, seed, wc?.heightResp ?? 0.6, wc ? wc.turb * 0.75 : 0.3, gx) * (sc / Math.max(1e-6, affScale(local)));
          sw = [rwy, Math.max(1e-3, hw), bend, sway.flutter * hw * 0.025]; bendPad = Math.abs(bend) * 1.5 + Math.abs(sw[3]) * 2;
        }
        const fl = !sw && !nd.warp ? nd.motion?.find((q) => q.type === "flicker") as Extract<NonNullable<ShapeNode["motion"]>[number], { type: "flicker" }> | undefined : undefined;
        if (fl) {      // fire licks sideways: the same GPU bend as wind sway, driven by its own fast noise
          const ry = fl.root ?? b.y1, hl = fl.h ?? b.y1 - b.y0, sc = affScale(m), [, rwy] = affApply(m, 0, ry), ph = (fl.phase ?? 0) * 7.1;
          const bend = hl * sc * fl.amount * 0.3 * (noise1(tm * fl.speed * 2.2 + seed * 5 + ph + 90) - 0.5) * 2;
          sw = [rwy, Math.max(1e-3, hl * sc), bend, hl * sc * 0.02 * fl.amount]; bendPad = Math.abs(bend) * 1.5 + hl * sc * 0.05;
        }
        let wa: Vis["wa"], fade = 0;
        if (nd.water) { const sc = affScale(m), rw = Math.max(0.5, nd.water.ripple * sc); wa = [affApply(m, 0, b.y0)[1], rw, 0.9 / rw, nd.water.reflect]; fade = nd.water.fade * sc; }
        if (o <= 0) continue;
        const pad = strokePad(nd.stroke) + (nd.blur ? nd.blur * 2.2 : 0) + (nd.glow ? nd.glow.size * 2.2 / Math.max(1e-6, affScale(local)) : 0);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        const wb = nd.warp ? warpBox(nd.warp, b.x0 - pad, b.y0 - pad, b.x1 + pad, b.y1 + pad) : null;      // a bending shape (A1): where its warped grid reaches
        for (const [x, y] of wb ? [[wb.x0, wb.y0], [wb.x1, wb.y0], [wb.x0, wb.y1], [wb.x1, wb.y1]] : [[b.x0 - pad, b.y0 - pad], [b.x1 + pad, b.y0 - pad], [b.x0 - pad, b.y1 + pad], [b.x1 + pad, b.y1 + pad]]) { const q = affApply(m, x, y); x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
        x0 -= bendPad; x1 += bendPad;
        if (x1 < view.cx - halfW || x0 > view.cx + halfW || y1 < view.cy - halfH || y0 > view.cy + halfH) continue;      // off screen: not drawn, not rasterised
        if (nd.fill?.type === "texture" && !this.texOk(scene, nd.fill.tex)) continue;      // its texture is still loading: drawn when ready
        if (nd.stroke?.brush && !tipImgReady(nd.stroke.brush.r)) { void loadTipImg(nd.stroke.brush.r.tipImg).then(() => this.onDirty()); continue; }      // BR2b: a picture tip still loading
        let c = KEYS.get(nd);
        if (!c) { c = objKey(nd.geom) + objKey(nd.fill) + (nd.stroke ? objKey(nd.stroke) : "") + (nd.blur ? "b" + Math.round(nd.blur * 10) : ""); KEYS.set(nd, c); }
        const topM = maskStack[maskStack.length - 1], dm = topM && "direct" in topM ? topM.direct : undefined;      // (a direct cut may be inverted: shade crescents)
        const ms0 = shadowing ? (shadowing.onto ? { id: shadowing.onto, mode: "alpha" as const, invert: false } : undefined) : (nd.extra as { mask?: MaskSpec } | undefined)?.mask ?? (topM && !("direct" in topM) ? topM : undefined), bs = shadowing ? undefined : (nd.extra as { bump?: BumpSpec } | undefined)?.bump;
        const ms = dm ? undefined : ms0;
        let mask: RasterMask | undefined, bump: RasterBump | undefined;
        if (dm) mask = { items: [{ geom: dm.geom, fill: { type: "solid", color: "#ffffff" }, rel: rnd(affMul(affInv(local), dm.world)), ...(dm.blur ? { blur: Math.round(dm.blur / Math.max(1e-6, affScale(local)) * 4) / 4 } : {}) }], mode: "alpha", invert: !!dm.invert };
        if (ms && scene.nodes[ms.id]) { const items = itemsUnder(local, ms.id); if (items.length) mask = { items, mode: ms.mode === "luma" ? "luma" : "alpha", invert: !!ms.invert }; }
        if (!mask && !shadowing && nd.kind === "shape") {      // merged outlines (the line hidden inside its neighbour near the joint) + an arm fading behind the body (extra.behind on its part group)
          const jmI = (nd.extra as { jm?: unknown } | undefined)?.jm ? jointMaskItems(scene, nd, local).map((q) => ({ ...q, rel: rnd(q.rel), ...(q.clip ? { clip: { x: Math.round(q.clip.x * 10) / 10, y: Math.round(q.clip.y * 10) / 10, r: Math.round(q.clip.r * 10) / 10, soft: q.clip.soft } } : {}) })) : [];
          const bhI = behindMaskItems(scene, nd, local).map((q) => ({ ...q, rel: rnd(q.rel), clip: { x: Math.round(q.clip!.x * 10) / 10, y: Math.round(q.clip!.y * 10) / 10, r: Math.round(q.clip!.r * 10) / 10, soft: q.clip!.soft } }));
          if (bhI.length) { const sk = Math.round((1.5 / Math.max(1e-6, affScale(m) * pxPerUnit)) * 100) / 100; for (const q of bhI) (q as { shrink?: number }).shrink = sk; }      // hidden only 1.5 px inside the body: no seam at its edge
          const mb = (nd.extra as { mb?: { id: string } } | undefined)?.mb, mn = mb ? scene.nodes[mb.id] : undefined; if (mn?.kind === "shape") jmI.push({ geom: mn.geom, fill: mn.fill, rel: rnd(affMul(affInv(local), worldAff(scene, mn, false))) });      // a line inside the joined outline of melted parts
          if (jmI.length || bhI.length) mask = { items: [...jmI, ...bhI], mode: "alpha", invert: true };
        }
        if (bs && bs.on !== false) {
          const tex = bs.src === "texture" && bs.tex && this.texOk(scene, bs.tex) ? { type: "texture" as const, tex: bs.tex, scale: Math.max(4, bs.scale), angle: 0, ox: 0, oy: 0, bg: null, tint: "#ffffff", tintAmount: 0 } : undefined;
          if (bs.src !== "texture" || tex) bump = { src: bs.src === "shapes" ? "shapes" : bs.src === "texture" ? "texture" : "noise", scale: bs.scale || 30, strength: bs.strength ?? 0.6, angle: bs.sun ? sunAngle : bs.angle ?? -45, ...(tex ? { tex } : {}), ...(bs.src === "shapes" && bs.node ? { items: itemsUnder(local, bs.node) } : {}) };
        }
        if (mask && !shadowing) {      // its own mask (or the cut of its shade) inside a masked group: the group's mask cuts it as well
          const own = (nd.extra as { mask?: MaskSpec } | undefined)?.mask; let up: MaskSpec | undefined = dm ? own : undefined; if (dm || own) for (let q = maskStack.length - 1; q >= 0 && !up; q--) { const z = maskStack[q]; if (!("direct" in z)) up = z; }
          // a shape in a masked group INSIDE another masked group (an iris: cut by the Face, in a group cut by its eye): the outer mask cuts it
          // too. Only the inner one did, so a closed eye (Blink) left the iris showing above the lid.
          else if (ms && !own) for (let q = maskStack.length - 1; q >= 0 && !up; q--) { const z = maskStack[q]; if (!("direct" in z) && z.id !== ms.id) up = z; }
          if (up && up.id !== ms?.id && up.mode !== "luma" && !up.invert) { const also = itemsUnder(local, up.id); if (also.length) mask = { ...mask, also }; }
        }
        if (mask || bump) c = c + "|" + hashStr(JSON.stringify([mask ? { ...mask, items: mask.items.map((q) => ({ ...q, geom: objKey(q.geom) })), ...(mask.also ? { also: mask.also.map((q) => ({ ...q, geom: objKey(q.geom) })) } : {}) } : 0, bump]));
        // a huge shape (much bigger than the view: sky, ground, a long river at high zoom): rasterise only the part around the view (snapped to
        // half-view steps, so panning reuses it) - one shape never fills an atlas page with pixels nobody sees
        let crop: RasterJob["crop"]; const cBase = c;
        if (!sw && !nd.water && !nd.warp && (x1 - x0) * (y1 - y0) > halfW * halfH * 16) {
          const vx0 = Math.floor((view.cx - 1.5 * halfW) / halfW) * halfW, vx1 = Math.ceil((view.cx + 1.5 * halfW) / halfW) * halfW, vy0 = Math.floor((view.cy - 1.5 * halfH) / halfH) * halfH, vy1 = Math.ceil((view.cy + 1.5 * halfH) / halfH) * halfH;
          const mi = affInv(m); let cx0 = Infinity, cy0 = Infinity, cx1 = -Infinity, cy1 = -Infinity;
          for (const [px, py] of [[vx0, vy0], [vx1, vy0], [vx0, vy1], [vx1, vy1]]) { const q = affApply(mi, px, py); cx0 = Math.min(cx0, q[0]); cy0 = Math.min(cy0, q[1]); cx1 = Math.max(cx1, q[0]); cy1 = Math.max(cy1, q[1]); }
          if (cx0 > b.x0 || cy0 > b.y0 || cx1 < b.x1 || cy1 < b.y1) { crop = { x0: cx0, y0: cy0, x1: cx1, y1: cy1 }; c = c + "|v" + [vx0, vy0, vx1, vy1].map((q) => Math.round(q)).join(","); }
        }
        const kRaw = affScale(m) * (sc0 / Math.max(1e-9, affScale(local))) * pxPerUnit * (nd.warp?.kind === "cage" ? cageStretch(nd.warp, b) : 1), k = bucket(kRaw), key = c + "@" + k, v: Vis = { nd, m, o, c, k, key, sw, seed, wa, fade, fx, ...(nd.warp ? { wp: nd.warp } : {}) };
        if (crop) {      // under the cropped part: the whole shape small (<= ~1024 px), shown where a new part is still on its way while panning
          const kl = bucket(kRaw * Math.min(1, 1024 / Math.max(1, Math.max(x1 - x0, y1 - y0) * pxPerUnit))); v.under = cBase + "@" + kl;
          if (!this.entries.has(v.under) && !this.held.has(v.under)) jobs.push({ key: v.under, geom: nd.geom, fill: nd.fill, stroke: nd.stroke, k: kl, ...(nd.blur ? { blur: nd.blur } : {}), ...(mask ? { mask } : {}), ...(bump ? { bump } : {}) });
        }
        if (!shadowing && !shading && !wa && nd.depth > 0 && !MAP_SKIP.test(nd.name) && !(nd.glow && nd.glow.strength > 0) && nd.blend !== "add") {      // real shadows (9f): its caster id
          const ob = (nd.extra as { obj?: string } | undefined)?.obj;
          if (castCur) v.cid = castId(castCur.key);
          else if (castGen) { if (ob !== "-") v.cid = castId(castGen + "@" + (nd.gi ?? nd.id) + (ob ? "#" + ob.replace(/~$/, "") : "")); }
          else if (casts(nd) && (x1 - x0) * (y1 - y0) < fw * fh * 0.35) v.cid = castId(nd.id);      // (not the ground / sky)
        }
        if (!shadowing && !shading && !wa && nd.depth > 0 && nd.fill && !MAP_SKIP.test(nd.name) && !(nd.glow && nd.glow.strength > 0)) {      // object maps (9d)
          const own = inRig ? null : specFor(nd, false, MI?.get(nd.id));
          const obj = (nd.extra as { obj?: string } | undefined)?.obj;      // a part of an imported drawing: its object's own map ("-" = flat)
          if (own) v.mp = { spec: own, oid: nd.id, oW: m };
          else if (mapCur && obj !== "-") v.mp = { spec: mapCur.spec, oid: (mapCur.oid ?? mapCur.gid + "@" + (nd.gi ?? nd.id)) + (obj ? "#" + obj.replace(/~$/, "") : ""), oW: mapCur.oW };      // a generator: one map per item
        }
        if (!this.entries.has(key) && !this.held.has(key)) jobs.push({ key, geom: nd.geom, fill: nd.fill, stroke: nd.stroke, k, ...(nd.blur ? { blur: nd.blur } : {}), ...(mask ? { mask } : {}), ...(bump ? { bump } : {}), ...(crop ? { crop } : {}) });
        if (nd.glow && nd.glow.strength > 0) {
          const gsize = nd.glow.size / Math.max(1e-6, sc0), gk = "g" + c + nd.glow.color + Math.round(gsize * 100) + "@" + k;
          v.gk = gk; v.gsize = gsize;
          if (!this.entries.has(gk)) jobs.push({ key: gk, geom: nd.geom, fill: null, stroke: null, k, glow: { color: nd.glow.color, size: gsize } });
        }
        if (shadowing) v.shw = true; vis.push(v);
        if (sx) sxMark(true);
        // inner shade (own or from its group): crescents on the side away from the light (and a lit rim for duo / tone), each = this shape
        // repainted, cut by itself shifted toward / away from the light
        const shd0 = shadowing || shading ? null : ((nd.extra as { shade?: ShadeSpec } | undefined)?.shade ?? shadeCur);
        if (shd0 && shd0.on !== false && nd.fill && !dm && !v.mp) {
          const cxy = affApply(local, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), dir = shd0.light === "angle" ? angleDir(shd0.angle) : lightDir(scene, cxy[0], cxy[1], sunSt, srcL);
          const shd = sunSt ? shd0 : shadeFrom(shd0, mainLight(cxy[0], cxy[1], srcL));      // the ruling light's shade settings (unless "own settings")
          const size = Math.min(b.x1 - b.x0, b.y1 - b.y0) * affScale(local), base = scene.nodes[id] as ShapeNode;
          let cache = shadeNodes.get(base); if (!cache || cache.size > 40) { cache = new Map(); shadeNodes.set(base, cache); }      // (animated light settings make new looks: keep it small)
          shading = true;
          shadeLayers(shd).forEach((L, li) => {
            const ck = JSON.stringify(shd) + li; let rp = cache!.get(ck);      // the repainted node, reused frame to frame (stable raster keys)
            if (!rp) { rp = { ...base, fill: L.paint(base.fill), stroke: null, glow: undefined, water: undefined, extra: undefined, blur: undefined } as ShapeNode; cache!.set(ck, rp); }
            const s2 = L.shift * size * (L.toward ? 1 : -1), Tw: Aff = [1, 0, 0, 1, dir[0] * s2, dir[1] * s2];
            override.set(id, rp); maskStack.push({ direct: { geom: nd.geom, world: affMul(Tw, local), invert: true, ...(L.soft ? { blur: L.soft * size } : {}) } });
            walk([id], parent, op * L.op, wctx, dfr, dctx, false, tm0, fxc, false);
            maskStack.pop(); override.delete(id);
          });
          shading = false;
        }
        if (cu?.role === "art" && cu.ref && !artBusy.has(cu.ref) && scene.nodes[cu.ref] && !shadowing) {      // a portrait token: that object, scaled into the circle and cut to it
          const ref = scene.nodes[cu.ref], c = anchorOf(scene, cu.ref, "center"), tp = anchorOf(scene, cu.ref, "top"), lf = anchorOf(scene, cu.ref, "left");
          if (c && tp && lf) {
            const half = Math.max(c[0] - lf[0], c[1] - tp[1], 1), k = ((cu.r ?? 60) * 0.95) / half, P = ref.parent && scene.nodes[ref.parent] ? worldAff(scene, scene.nodes[ref.parent], false) : ([1, 0, 0, 1, 0, 0] as Aff);
            const M = affMul(affMul(local, [k, 0, 0, k, 0, 0]), [1, 0, 0, 1, -c[0], -c[1]]);
            artBusy.add(cu.ref); override.set(cu.ref, { ...ref, visible: true }); maskStack.push({ direct: { geom: nd.geom, world: local } });
            walk([cu.ref], affMul(M, P), o, null, 0, [], false, tm, fxc, false);
            maskStack.pop(); override.delete(cu.ref); artBusy.delete(cu.ref);
          }
        }
      }
    };
    walk(zSorted(scene, scene.root), [1, 0, 0, 1, 0, 0], 1);
    if (sfxScreen.flash) { const fl = flashShape(fw, fh, sfxScreen.flash.color); override.set(fl.id, fl); walk([fl.id], [1, 0, 0, 1, 0, 0], sfxScreen.flash.a); override.delete(fl.id); }      // a caption emotion's flash
    let ordered = stageSort(scene, depthSortRuns(scene, vis, (v) => v.nd), (v) => v.nd);      // + characters on the 3D stage among the world objects by distance      // neighbouring generators: drawn by distance (far tree behind near grass)
    // lights (Stage 3): the scene's lights + (autoLights) lamps / fires on screen; at most 8 reach the shader
    const camL = camAff(cam, fw, fh, 1), camS = affScale(camL), LT: { x: number; y: number; r: number; I: number; col: [number, number, number]; spot: [number, number, number, number]; light: Light | null; fx?: Id; X?: [number, number, number, number]; Y?: [number, number, number, number] }[] = [];
    const FALL = { smooth: 0, linear: 1, inverse: 2, constant: 3 } as const;
    let sun: Light | null = null;
    for (const L of scene.lights ?? []) {
      if (!L.on) continue;
      if (L.type === "sun") { if (!sun) sun = L; continue; }
      const [x, y] = affApply(camL, L.x, L.y), a = (L.angle * Math.PI) / 180;
      const col = L.kelvin ? kelvinRGB(L.kelvin) : hex(L.color), area = L.type === "area", inner = Math.min(Math.max(0, L.inner ?? L.spread * 0.6), Math.max(1, L.spread));
      LT.push({ x, y, r: Math.max(1, L.radius * camS), I: L.intensity, col, spot: L.type === "spot" ? [Math.cos(a), Math.sin(a), Math.cos((Math.max(1, L.spread) * Math.PI) / 180), 1] : [0, 0, 0, 0], light: L,
        X: [Math.max(0, Math.min(0.95, L.near ?? 0)), FALL[L.falloff ?? "smooth"] ?? 0, area ? 1 : Math.max(0.05, L.aspect ?? 1), area ? ((L.rot ?? 0) * Math.PI) / 180 : ((L.rot ?? 0) * Math.PI) / 180], Y: [Math.cos((inner * Math.PI) / 180), area ? ((L.w ?? 400) / 2) * camS : 0, area ? ((L.h ?? 200) / 2) * camS : 0, area ? 1 : 0] });
    }
    // Match scene (F1): the real effects are worked out first, so that a fire lights what stands near it
    const FM = matchOf(scene), fxD = new Map<Vis, Drawn | null>(), fxG = new Map<Id, { L: RealFx[]; n: ShapeNode; li: FxLight | null }>(), SL = FM.on ? sceneLight(scene, sunSt) : null;
    const hasFx = !!SL && ordered.some((v) => v.em !== undefined && !v.sx), ST = hasFx ? standsOf(scene, ordered) : null, holder = (n: ShapeNode) => (n.parent ? scene.nodes[n.parent] : n), bases = new Map<Id, Base | null>(), baseFor = (n: ShapeNode): Base | null => { if (!ST) return null; const k = fxKey(scene, n); let b = bases.get(k); if (b === undefined) { const o = ownOf(holder(n)); bases.set(k, (b = o.off ? null : fxBaseOf(scene, n, o, ST))); } return b; };
    if (SL && FM.twos > 1) for (const v of ordered) if (v.em !== undefined && !v.sx) v.em = (Math.floor((v.em * fpsA) / FM.twos + 1e-6) * FM.twos) / fpsA;      // moves on every second or third picture, like drawn animation
    for (const v of ordered) { if (v.em === undefined || v.sx) continue; const e = emitOf(v.nd)!; if (!emVal(e, "real") || emVal(e, "ribbon")) continue; const B0 = baseFor(v.nd), d = drawnAt(scene, v.nd, v.em, cam, v.o, hazeK, undefined, B0 && ST && hazeK > 0 ? Math.min(0.6, hazeK * (1 - depthAt(ST, B0.y)) * 0.62 * FM.depth) : 0); fxD.set(v, d); if (!d?.real && !B0?.touch) continue; const k = fxKey(scene, v.nd); let g = fxG.get(k); if (!g) fxG.set(k, (g = { L: [], n: v.nd, li: null })); if (d?.real) g.L.push(d.real); }      // (a group with nothing alive can still have its mark on the ground)
    if (SL && fxG.size) {
      const all: { k: Id; g: FxLight; c: number }[] = []; let z = 0;
      for (const [k, g] of fxG) { z++; const own = ownOf(g.n.parent ? scene.nodes[g.n.parent] : g.n), c = own.off ? 0 : own.cast ?? FM.cast; if (c <= 0) continue; g.li = effectLight(g.L, time, z * 7.3); if (g.li) all.push({ k, g: g.li, c }); }
      all.sort((a, b) => b.g.I * b.g.r - a.g.I * a.g.r); for (const q of all.slice(0, 4)) if (LT.length < 8) LT.push({ x: q.g.x, y: q.g.y, r: q.g.r, I: q.g.I * q.c * (2.05 - 1.55 * SL.day), col: q.g.col, spot: [0, 0, 0, 0], light: null, fx: q.k, X: [0, 0, q.g.asp, 0] });
    }
    // Match scene, steps 5 and 6: marks on the ground, and the effect takes its place between the things that stand there
    const marks = new Map<Vis, { M: Mark[]; paint: number }>(), split = new Map<Vis, 0 | 1 | 2>(), litDone = new Set<RealFx>();
    if (SL && ST) for (const [k, g] of fxG) {
      const B = baseFor(g.n); if (!B) continue; const own = ownOf(holder(g.n)), E = ordered.filter((v) => v.em !== undefined && !v.sx && fxKey(scene, v.nd) === k), first = E[0]; if (!first) continue; let i0 = ordered.indexOf(first), SN = standsOf(scene, ordered);
      const M = FM.ground > 0 && B.touch ? marksOf(scene, B, E.map((v) => v.nd), g.L, first.em! * fpsA, FM.ground, SL.day, g.li, onWater(scene, ordered, i0, B)) : [];
      if (M.length) { const nd = first.nd, v: Vis = { nd, m: first.m, o: 1, c: "", k: 1, key: "", seed: 0, em: first.em }; marks.set(v, { M, paint: own.paint ?? FM.paint }); const a = markAt(scene, ordered, SN, i0, B, M, 16 * B.k); ordered = [...ordered.slice(0, a), v, ...ordered.slice(a)]; i0++; SN = standsOf(scene, ordered); }
      if (FM.depth <= 0 || own.flat) continue; const P = placeOf(scene, ordered, SN, i0, B, boxOfFx(g.L), 16 * B.k); if (!P.mid.length && !P.near.length) continue;
      const take = (q: { from: number; to: number }[]) => q.sort((a, b) => a.from - b.from).flatMap((a) => ordered.slice(a.from, a.to + 1)), mid = take(P.mid), near = take(P.near), gone = new Set([...mid, ...near]), rest = ordered.filter((v) => !gone.has(v)), a = rest.indexOf(first), z = rest.indexOf(E[E.length - 1]), body = rest.slice(a, z + 1);
      let back: Vis[] = [], front = body; if (mid.length) { const top = topSheet(body.map((v) => fxD.get(v)?.real)); front = body.slice(top); back = body.map((v, i) => { if (i < top) { split.set(v, 2); return v; } const w = { ...v }; fxD.set(w, fxD.get(v) ?? null); split.set(w, 0); split.set(v, 1); return w; }); }      // only the top cloud is parted: what lies under it stays under it
      ordered = [...rest.slice(0, a), ...back, ...mid, ...front, ...near, ...rest.slice(z + 1)];
    }
    if (scene.autoLights !== false) for (const v of ordered) {
      if (LT.length >= 8) break;
      const nm = v.nd.name;
      if (!nm.endsWith("lamp glass") && !nm.endsWith("· flame")) continue;
      const b = geomBox(v.nd.geom), [x, y] = affApply(v.m, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), h = (b.y1 - b.y0) * affScale(v.m), fire = nm.endsWith("flame");
      const g = v.nd.parent ? scene.nodes[v.nd.parent] : undefined, lampH = g && g.kind === "group" && g.gen ? g.gen.size * affScale(v.m) : h * 12;      // a lamp lights about its own height around it (reaches the ground)
      // lamp: the light is centred under the head, where its light falls
      const lg = fire ? 1 : lampGlow(v.nd); if (lg <= 0.001) continue;
      LT.push({ x, y: fire ? y : y + lampH * 0.4, r: Math.max(40, fire ? h * 6 : lampH * 1.2), I: fire ? 1 : 0.6 * lg, col: hex(v.nd.glow?.color ?? "#ffd27a"), spot: [0, 0, 0, 0], light: null });
    }
    const LU = this.lightU, nl = Math.min(8, LT.length);
    LU.n = nl; this.lightsUsed = LT.slice(0, nl).map((q) => ({ x: q.x, y: q.y, r: q.r, color: "#" + q.col.map((c0) => Math.round(c0 * 255).toString(16).padStart(2, "0")).join(""), auto: !q.light }));
    for (let i = 0; i < nl; i++) {      // per light, how it lights surfaces (9b)
      const Lq = LT[i].light, su = Lq?.surf, grp = LT[i].fx ? 1 : -1, rimS = su?.rim ?? 1;
      LU.B.set([su?.blend === "multiply" ? 1 : su?.blend === "subtract" ? 2 : 0, su?.rimOnly ? -Math.max(0.01, rimS) : rimS, grp, su?.normals === false ? 0 : Math.max(10, (Lq ? su?.height ?? Lq.shadow?.height ?? 400 : LT[i].r * 0.3) * (Lq ? camS : 1))], i * 4);
    }
    {      // the key light for object maps: toward the sun (Sun & time) / key light / top-left, raised by its height; shadow tint
      const ML = mapLightOf(scene), v = lightDir(scene, fw / 2, fh / 2, sunSt ?? null, []), e = (Math.max(5, Math.min(85, ML.elev)) * Math.PI) / 180, kc = sun ? (sun.kelvin ? kelvinRGB(sun.kelvin) : hex(sun.color)) : [1, 1, 1], tc = hex(ML.tint);
      LU.K.set([v[0] * Math.cos(e), v[1] * Math.cos(e), Math.sin(e), Math.max(0, Math.min(0.95, ML.shade))]); LU.KR.set([kc[0], kc[1], kc[2], ML.rim]); LU.A.set([tc[0], tc[1], tc[2], 1]);
    }
    for (let i = 0; i < nl; i++) { const q = LT[i]; LU.P.set([q.x, q.y, q.r, q.I], i * 4); LU.C.set(q.col, i * 3); LU.S.set(q.spot, i * 4); LU.X.set(q.X ?? [0, 0, 1, 0], i * 4); LU.Y.set(q.Y ?? [1, 0, 0, 0], i * 4); }
    const sunDir = sun ? [Math.cos((sun.angle * Math.PI) / 180), Math.sin((sun.angle * Math.PI) / 180)] : null;
    if (sun) LU.rim = hex(sun.color);
    const linked = (L: Light | null, n: ShapeNode) => !L || L.link === "all" || (L.link === "only" ? L.ids.includes(n.id) || (!!n.parent && L.ids.includes(n.parent)) : !(L.ids.includes(n.id) || (!!n.parent && L.ids.includes(n.parent))));
    const NO_LIGHT = /(light cone|light pool|glint|halo|lamp glass|flame|ember|cast shadow|light shape|shadow shape)$/;
    // 2) a few small new bitmaps (an edit, a shape being changed): rasterise right now so the next frame is complete (no flicker)
    // 2a) GPU vector raster: every changed shape it can draw (solid fills / strokes, any outline) goes into its atlas slot NOW, on the GPU
    let gpuN = 0, cpuJobs = jobs;      // (gradients, blur, masks and small shapes with thin lines: gpuSoft.ts)
    if (this.gpu && this.gpuOn && jobs.length) {
      const T = performance.now(), rest: RasterJob[] = [], list: GpuJob[] = [], soft: GpuJob[] = [], seen = new Set<string>();
      // the pages this frame draws from (found only when room runs out): every other page may go at once
      let live: Set<number> | null = null, quick = 0;
      const liveNow = () => { if (live) return live; live = new Set<number>(); if (this.white) live.add(this.white.page);
        for (const v of vis) { const e = this.entries.get(v.key) ?? this.nearest(v.c, v.k); if (e) live.add(e.slot.page); const u = v.under ? this.entries.get(v.under) : undefined; if (u) live.add(u.slot.page); const g = v.gk ? this.entries.get(v.gk) ?? this.nearest(v.gk.slice(0, v.gk.lastIndexOf("@")), v.k) : undefined; if (g) live.add(g.slot.page); }
        for (const [k, e] of this.entries) if (k.charCodeAt(0) === 77 && k.charCodeAt(1) === 124) live.add(e.slot.page);      // "M|": object maps
        return live; };
      // the pictures this frame draws (what tidy() keeps)
      const shown = () => { const k = new Set<Entry>(), add = (e: Entry | undefined) => { if (e) k.add(e); };
        for (const v of vis) { add(this.entries.get(v.key) ?? this.nearest(v.c, v.k)); if (v.under) add(this.entries.get(v.under)); if (v.gk) add(this.entries.get(v.gk) ?? this.nearest(v.gk.slice(0, v.gk.lastIndexOf("@")), v.k)); } return k; };
      let tidied = false;
      const cand: { j0: RasterJob; j: RasterJob; mq: ReturnType<typeof measure>; plain: boolean }[] = [], now = performance.now();
      for (const j0 of jobs) {
        if (seen.has(j0.key)) continue; seen.add(j0.key);      // (two shapes with the same picture ask once)
        let j = j0;
        const plain = gpuCan(j); if ((!plain && !(this.soft && gpuSoftCan(j))) || performance.now() - T > (this.nearest(j.key.slice(0, j.key.lastIndexOf("@")), j.k) ? 24 : 200)) { rest.push(j); continue; }      // (a frame budget: a huge first load streams the rest. A shape with nothing to stand in for it is made now: a frame a little later is better than a character without its face - owner's video 2026-12-30)
        let mq = measure(j);
        if (mq.ok && (mq.pw > GPU_MAX || mq.ph > GPU_MAX)) {
          // too big for the GPU's scratch sheet: drawn a little smaller NOW, so this frame is complete; the sharp one comes from the workers
          // when the shape is still asked for in a later frame (= it rests). It used to wait for the workers with a stand-in from another pose.
          const at = j.key.lastIndexOf("@"), kq = +((mq.k * GPU_MAX * 0.995) / Math.max(mq.pw, mq.ph)).toPrecision(5), qk = j.key.slice(0, at) + "@" + kq;
          if (this.entries.has(qk)) { if (now - this.tight > 2000) rest.push(j); continue; }
          j = { ...j, key: qk, k: kq }; mq = measure(j); quick++;
        }
        if (!mq.ok || mq.pw > GPU_MAX || mq.ph > GPU_MAX) { rest.push(j0); continue; }
        cand.push({ j0, j, mq, plain });
      }
      // tall ones first: the atlas packs in shelves, and in scene order (big hair, a small brow, a big face ...) one turning head took 6 of
      // the 8 pages for 2 pages' worth of pictures
      if (cand.length > 8) cand.sort((a, b) => b.mq.ph - a.mq.ph);
      const page = this.atlas.size * this.atlas.size, need = cand.reduce((a, c) => a + (c.mq.pw + 2) * (c.mq.ph + 2), 0);
      if (need > page * 0.25) {      // a frame of new pictures (a head that turns): pages nothing draws from go first, so the new ones pack together
        let empty = this.atlas.maxPages - this.atlas.pages.length + this.atlas.pages.filter((q) => !q.used).length;
        for (const want = Math.min(this.atlas.maxPages, Math.ceil(need / (page * 0.6))); empty < want && this.evictFree(liveNow()); ) empty++;
      }
      // everything in this frame, or everything a little smaller: when the atlas cannot hold a frame's pictures at full size (a big head on
      // a sharp screen needs 20-30 MP of them, the atlas has 33), all of them are made smaller by the same amount. No shape waits or shows an
      // old pose's picture.
      type Put = { j: RasterJob; plain: boolean; mq: ReturnType<typeof measure>; slot: Slot };
      let put: Put[] = [];
      const room = (w: number, h: number) => { const fits = w + 2 <= this.atlas.size && h + 2 <= this.atlas.size; let slot = this.atlas.alloc(w, h);
        while (!slot && fits && this.evict()) slot = this.atlas.alloc(w, h);
        while (!slot && fits && this.evict(true)) slot = this.atlas.alloc(w, h);
        while (!slot && fits && this.evictFree(liveNow())) slot = this.atlas.alloc(w, h);
        return slot; };
      this.dropped.length = 0;
      for (const f of cand.length ? [1, 1, 0.8, 0.64, 0.5, 0.36, 0.25, 0] : []) {      // (full size twice: the second time after the pages were tidied)
        const keep = this.atlas.pages.map((q) => ({ used: q.used, shelves: q.shelves.map((z) => ({ ...z })) })), u0 = this.pageUsed.slice(), e0 = this.pageExact.slice(), d0 = this.dropped.length;
        let ok = true; put = [];
        for (const c of cand) {
          let j = c.j, mq = c.mq;
          if (f < 1) { if (!f) { rest.push(c.j0); continue; } const at = c.j0.key.lastIndexOf("@"), kq = +(mq.k * f).toPrecision(5), qk = c.j0.key.slice(0, at) + "@" + kq; if (this.entries.has(qk)) continue; j = { ...c.j0, key: qk, k: kq }; mq = measure(j); if (!mq.ok) continue; }
          const slot = room(mq.pw, mq.ph); if (!slot) { ok = false; break; }
          this.pageUsed[slot.page] = this.pageExact[slot.page] = this.frame; put.push({ j, plain: c.plain, mq, slot });
        }
        if (ok) { if (f < 1) this.tight = now; break; }
        const gone = new Set(this.dropped.slice(d0)); this.atlas.pages = keep.map((q, p) => (gone.has(p) ? { shelves: [], used: 0 } : q)); this.pageUsed = u0; this.pageExact = e0;      // take the try back
        if (!tidied) { tidied = true; this.tidy(shown()); }
      }
      this.dropped.length = 0; if (this.crowded && !tidied && !put.length) this.tidy(shown());      // (a drawing of the workers found no room)
      for (const { j, plain, mq, slot } of put) (plain && !(this.soft && twice(j, mq.k, mq.pw, mq.ph)) ? list : soft).push({ job: j, page: slot.page, x: slot.x, y: slot.y, pw: mq.pw, ph: mq.ph, x0: mq.x0, y0: mq.y0, k: mq.k });
      if (quick) this.retrySoon();
      if (list.length + soft.length) {
        const all = [...list, ...soft]; this.ensureLayers(Math.max(...all.map((q) => q.page)) + 1);
        this.gpu.run(list, this.tex!); this.soft?.run(soft, this.tex!);
        for (const q of all) {      // live only if their page was not evicted meanwhile
          if ((this.pageUsed[q.page] ?? -1) !== this.frame) continue;
          this.entries.set(q.job.key, { slot: { page: q.page, x: q.x, y: q.y, w: q.pw, h: q.ph }, x0: q.x0, y0: q.y0, w: q.pw / q.k, h: q.ph / q.k });
          const at = q.job.key.lastIndexOf("@"), c = q.job.key.slice(0, at), kk = +q.job.key.slice(at + 1), lst = this.byContent.get(c) || [];
          if (!lst.includes(kk)) lst.push(kk); this.byContent.set(c, lst);
        }
        gpuN = all.length; this.prof.gpuMs = (this.prof.gpuMs ?? 0) + performance.now() - T; this.prof.gpuJobs = (this.prof.gpuJobs ?? 0) + gpuN;
      }
      cpuJobs = rest;
    }
    // 2b) the rest on the CPU: a few small ones right now, else the raster workers
    let sync = 0;
    if (cpuJobs.length && cpuJobs.length <= SYNC_JOBS && typeof OffscreenCanvas !== "undefined") {
      const px = cpuJobs.reduce((a, j) => { const q = measure(j); return a + q.pw * q.ph; }, 0);
      if (px <= SYNC_PX) {
        const T = performance.now();
        let rest = cpuJobs;
        while (rest.length) { const { res, used } = rasterBatch(rest); this.receive(res, true); rest = rest.slice(Math.max(1, used)); }
        sync = cpuJobs.length; this.prof.syncMs += performance.now() - T; this.prof.syncJobs += sync;
      }
    }
    if (!sync && cpuJobs.length) this.pool.request(cpuJobs);
    // object maps (9d): each object's map (made now within a small time budget; until then the last one / none)
    const mapUse = new Map<Id, { B: Aff; page: number; du: number } | null>();
    for (const v of vis) if (v.mp && !mapUse.has(v.mp.oid)) mapUse.set(v.mp.oid, this.mapFor(scene, v.mp, pxPerUnit));
    if (this.mapQ.size && this.runMaps()) { mapUse.clear(); for (const v of vis) if (v.mp && !mapUse.has(v.mp.oid)) mapUse.set(v.mp.oid, this.mapFor(scene, v.mp, pxPerUnit)); }
    // 3) instances (back to front); blend code per instance
    let n = 0;
    this.blends.length = 0;
    const wh = this.whiteSlot(), solid: Slot = { ...wh, x: wh.x + 1, y: wh.y + 1, w: 2, h: 2 }, I: Aff = [1, 0, 0, 1, 0, 0];
    const push = (m: Aff, x0: number, y0: number, w: number, h: number, s: Slot, t0: number, t1: number, t2: number, t3: number, blend: number, haze: number, sw?: Vis["sw"], seed = 0, wa?: Vis["wa"], fade = 0, fx?: Vis["fx"], sf?: number[], cid = 0, wp?: Warp) => {
      // half-texel inset of the UVs and the same inset of the quad (still 1:1): no bleeding from atlas neighbours
      this.pageUsed[s.page] = this.frame; if (!this.standIn) this.pageExact[s.page] = this.frame;
      const ins = s === solid ? 0 : 0.5, ix = (ins * w) / s.w, iy = (ins * h) / s.h, X0 = x0 + ix, Y0 = y0 + iy, X1 = x0 + w - ix, Y1 = y0 + h - iy;
      const u0 = (s.x + ins) / sz, v0 = (s.y + ins) / sz, u1 = (s.x + s.w - ins) / sz, v1 = (s.y + s.h - ins) / sz;
      // a bending shape (A1 mesh warp): its bitmap on a grid of cells, every grid corner moved by the warp - no new bitmap for a new pose
      if (wp) {
        // V6 FFD mesh detail: Fine / Ultra = smaller cells, more of them (strong bends stay smooth on big art)
        // owner 2026-12-11 (the spring demo at 9-22 fps): a BONE bend is smooth between bones, so its grid stops at a size the eye cannot
        // tell apart (High 6 px cells / max 64 a side, Medium 9 / 48, Low 14 / 32) - was 3 / 112: 3x the cells to blend and upload every
        // frame. An FFD lattice (Fine / Ultra) keeps its fine grid.
        const lq = wp.kind === "cage" ? Math.max(0, ...wp.ls.map((l) => l.q ?? 1)) : 0, bq = wp.kind === "cage" && wp.fb ? wp.fb.q ?? 6 : 0, ffdGrid = lq > 0 && lq * 3 >= bq;      // an FFD lattice's detail is 1..3, a bone bend's 1..10
        // (owner 2026-12-20 "density level needs to be high quality") a bone bend's Density is 1..10: cells from 16 px (1) down to 2.5 px (10),
        // up to 170 a side; with the layer's Subdivision mesh (CTA triangles: Density / Expand / Alignment) the fine grid only follows the
        // triangles - the mesh decides how the art bends
        const msh = wp.kind === "cage" && !!wp.fb?.mesh, qd = wp.kind === "cage" ? Math.max(1, lq, bq) : 0, bd = msh ? 10 : Math.max(1, Math.min(10, bq || 6)), gpx = !ffdGrid ? 16 - (bd - 1) * 1.5 : qd >= 3 ? 3 : qd === 2 ? 5 : qd === 1 ? 8 : GRID_PX, gmax = !ffdGrid ? Math.round(24 + (bd - 1) * 16) : qd >= 3 ? 112 : qd === 2 ? 88 : qd === 1 ? 64 : MAX_GRID;
        const sc = affScale(m) * pxPerUnit, ln = gridLines(wp, X0, X1, Y0, Y1, Math.max(2, Math.min(gmax, Math.round((w * sc) / gpx))), Math.max(2, Math.min(gmax, Math.round((h * sc) / gpx))));
        const gx = ln.xs.length - 1, gy = ln.ys.length - 1, U = ln.xs.map((q) => u0 + ((u1 - u0) * (q - X0)) / (X1 - X0 || 1)), Vv = ln.ys.map((q) => v0 + ((v1 - v0) * (q - Y0)) / (Y1 - Y0 || 1));      // V3: a bend warp's rows are dense in the bend only
        const G = this.grid.length >= (gx + 1) * (gy + 1) * 2 ? this.grid : (this.grid = new Float32Array((gx + 1) * (gy + 1) * 2 * 2));
        for (let j = 0; j <= gy; j++) for (let i = 0; i <= gx; i++) { const [px, py] = warpPoint(wp, ln.xs[i], ln.ys[j]), g = (j * (gx + 1) + i) * 2; G[g] = px; G[g + 1] = py; }
        for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
          if (this.data.length < (n + 1) * FLOATS) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; }
          const d = this.data, o = n * FLOATS, c00 = (j * (gx + 1) + i) * 2, c10 = c00 + 2, c01 = c00 + (gx + 1) * 2, c11 = c01 + 2;
          d[o] = m[0]; d[o + 1] = m[2]; d[o + 2] = m[4]; d[o + 3] = m[1]; d[o + 4] = m[3]; d[o + 5] = m[5];
          d[o + 6] = G[c00]; d[o + 7] = G[c00 + 1]; d[o + 8] = G[c11]; d[o + 9] = G[c11 + 1];
          d[o + 10] = U[i]; d[o + 11] = Vv[j]; d[o + 12] = U[i + 1]; d[o + 13] = Vv[j + 1];
          d[o + 14] = t0; d[o + 15] = t1; d[o + 16] = t2; d[o + 17] = t3; d[o + 18] = s.page; d[o + 19] = haze; d[o + 20] = seed; d[o + 21] = fade;
          d[o + 22] = d[o + 23] = d[o + 24] = d[o + 25] = 0;
          if (wa) { d[o + 26] = wa[0]; d[o + 27] = wa[1]; d[o + 28] = wa[2]; d[o + 29] = wa[3]; } else d[o + 26] = d[o + 27] = d[o + 28] = d[o + 29] = 0;
          if (fx) { d[o + 30] = fx[0] * pxPerUnit; d[o + 31] = fx[1] * pxPerUnit; d[o + 32] = fx[2]; d[o + 33] = fx[3]; } else d[o + 30] = d[o + 31] = d[o + 32] = d[o + 33] = 0;
          if (sf) for (let q = 0; q < 12; q++) d[o + 34 + q] = sf[q]; else for (let q = 0; q < 12; q++) d[o + 34 + q] = 0;
          d[o + 46] = cid; d[o + 47] = 0; d[o + 48] = 1; d[o + 49] = 0;
          d[o + 50] = G[c10]; d[o + 51] = G[c10 + 1]; d[o + 52] = G[c01]; d[o + 53] = G[c01 + 1];
          this.blends.push(blend === 3 ? 0 : blend); if (blend === 3) d[o + 47] = 1;
          n++;
        }
        this.prof.warpCells = (this.prof.warpCells ?? 0) + gx * gy;
        return;
      }
      // a swaying shape: as many strips as its height on screen needs for a smooth bend (tiny grass 1-2, a big tree 8)
      const rows = sw ? Math.max(1, Math.min(MAX_ROWS, Math.round((sw[1] * pxPerUnit) / 14))) : 1;
      for (let k = 0; k < rows; k++) {
        if (this.data.length < (n + 1) * FLOATS) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; }
        const d = this.data, o = n * FLOATS, a = k / rows, z = (k + 1) / rows;
        d[o] = m[0]; d[o + 1] = m[2]; d[o + 2] = m[4]; d[o + 3] = m[1]; d[o + 4] = m[3]; d[o + 5] = m[5];
        d[o + 6] = X0; d[o + 7] = k ? Y0 + (Y1 - Y0) * a : Y0; d[o + 8] = X1; d[o + 9] = k < rows - 1 ? Y0 + (Y1 - Y0) * z : Y1;
        d[o + 10] = u0; d[o + 11] = k ? v0 + (v1 - v0) * a : v0; d[o + 12] = u1; d[o + 13] = k < rows - 1 ? v0 + (v1 - v0) * z : v1;
        d[o + 14] = t0; d[o + 15] = t1; d[o + 16] = t2; d[o + 17] = t3; d[o + 18] = s.page; d[o + 19] = haze; d[o + 20] = seed; d[o + 21] = fade;
        if (sw) { d[o + 22] = sw[0]; d[o + 23] = sw[1]; d[o + 24] = sw[2]; d[o + 25] = sw[3]; } else d[o + 22] = d[o + 23] = d[o + 24] = d[o + 25] = 0;
        if (wa) { d[o + 26] = wa[0]; d[o + 27] = wa[1]; d[o + 28] = wa[2]; d[o + 29] = wa[3]; } else d[o + 26] = d[o + 27] = d[o + 28] = d[o + 29] = 0;
        if (fx) { d[o + 30] = fx[0] * pxPerUnit; d[o + 31] = fx[1] * pxPerUnit; d[o + 32] = fx[2]; d[o + 33] = fx[3]; } else d[o + 30] = d[o + 31] = d[o + 32] = d[o + 33] = 0;
        if (sf) for (let q = 0; q < 12; q++) d[o + 34 + q] = sf[q]; else for (let q = 0; q < 12; q++) d[o + 34 + q] = 0;      // object map (9d)
        d[o + 46] = cid; d[o + 47] = d[o + 48] = d[o + 49] = 0; d[o + 50] = d[o + 51] = d[o + 52] = d[o + 53] = 0;      // real shadows (9f): caster id
        this.blends.push(blend === 3 ? 0 : blend); if (blend === 3) d[o + 47] = 1;      // additive = premultiplied colour with alpha 0: drawn in the same batch as normal shapes (fewer draw calls)
        n++;
      }
    };
    const rect = (x: number, y: number, w: number, h: number, r: number, g: number, b: number, a: number) => push(I, x, y, w, h, solid, r * a, g * a, b * a, a, 0, 0);
    const [br, bg, bb] = hex(scene.frame.bg);
    push(I, 0, 0, fw, fh, solid, br, bg, bb, 1, 0, 0, undefined, 0, undefined, 0, undefined, GLOB);
    const parts: { at: number; v: Vis; mask: number; burn?: BurnDraw; open?: boolean }[] = []; let bnNow: BurnDraw | undefined;      // VFX emitters: where they come in the drawing order
    // blur by depth: how soft each thing is, in pixels (0 = sharp; depth 0 in front = captions, always sharp). backAt = the first thing that fills the frame
    const dofB = Math.max(0, cam?.blur ?? 0), dof: number[] | null = dofB > 0 ? [] : null, softOf = (nd: SceneNode): number => { if (!dof || onScreen(scene, nd)) return 0; const r = dofB * Math.abs(Math.max(0, nd.depth) - (cam?.focus ?? 1)) * Math.max(0.3, affScale(camAff(cam, fw, fh, nd.depth))) * pxPerUnit; return r < 0.6 ? 0 : Math.min(160, r); }; let dofNow = 0, backAt = -1;
    for (const v of ordered) {
      if (dof) { while (dof.length < n) dof.push(dofNow); dofNow = softOf(v.nd); if (backAt < 0 && dofNow > 0 && v.em === undefined && v.nd.kind === "shape" && fills(v.m, geomBox(v.nd.geom), fw, fh)) backAt = n; }
      if (v.bn?.id !== bnNow?.id) { if (bnNow) parts.push({ at: n, v, mask: 0, burn: bnNow }); if (v.bn) parts.push({ at: n, v, mask: 0, burn: v.bn, open: true }); bnNow = v.bn; }
      if (v.em !== undefined || v.sx) { let mask = 0; if (v.nd.depth > 0) for (let i = 0; i < nl; i++) if (linked(LT[i].light, v.nd)) mask |= 1 << i; parts.push({ at: n, v, mask }); continue; }
      this.standIn = false;
      const haze = hazeK > 0 && v.nd.depth > 0 && v.nd.depth < 1 ? Math.min(1, hazeK * (1 - v.nd.depth)) : 0;
      if (v.gk) { const g = this.entries.get(v.gk) || this.nearest(v.gk.slice(0, v.gk.lastIndexOf("@")), v.k); if (g) { const a = v.o * v.nd.glow!.strength; push(v.m, g.x0, g.y0, g.w, g.h, g.slot, a, a, a, a, BLEND_CODE.add, 0, v.sw, v.seed, undefined, 0, undefined, undefined, 0, v.wp); } }
      let e = this.entries.get(v.key);
      const lk = v.nd === scene.nodes[v.nd.id] ? v.nd.id : v.nd.id + "~";      // (a shape's inner shade is drawn as the same node: its picture must not stand in for the shape)
      if (e) this.lastByNode.set(lk, v.key);
      else { e = this.nearest(v.c, v.k); if (!e) { const last = this.lastByNode.get(lk); if (last) { e = this.entries.get(last); this.standIn = !!e; } } }
      let la: Vis["wa"];
      if (e && !v.wa && (nl || sun) && !(v.nd.blend && v.nd.blend !== "normal") && !NO_LIGHT.test(v.nd.name)) {
        let mask = 0;
        if (v.nd.depth > 0) for (let i = 0; i < nl; i++) if (linked(LT[i].light, v.nd) && !(LT[i].fx && v.nd.depth < 0.5)) mask |= 1 << i;      // the backdrop (depth 0: sky) is not lit
        let du = 0, dv = 0, rim = 0;
        if (sun && sunDir && sun.rim > 0 && v.nd.depth > 0 && linked(sun, v.nd)) {
          const M = v.m, det = M[0] * M[3] - M[1] * M[2] || 1e-9, lx = (M[3] * sunDir[0] - M[2] * sunDir[1]) / det, ly = (-M[1] * sunDir[0] + M[0] * sunDir[1]) / det, ll = Math.hypot(lx, ly) || 1;
          const rimLocal = Math.max(4.5, 1.5 / pxPerUnit) / Math.max(1e-6, affScale(M));      // rim width: ~4.5 scene units, at least 1.5 screen px
          du = (lx / ll) * rimLocal * (e.slot.w / sz) / e.w; dv = (ly / ll) * rimLocal * (e.slot.h / sz) / e.h; rim = Math.min(1, sun.rim * sun.intensity);
        }
        if (mask || rim) la = [du, dv, rim, mask];
      }
      let sfa: number[] | undefined;
      const mm = e && v.mp ? mapUse.get(v.mp.oid) : null;
      if (mm && v.mp) { const J = affMul(mm.B, affInv(v.mp.oW)), sp = v.mp.spec; sfa = [J[0], J[2], J[4], J[1], J[3], J[5], mm.page, mm.du, Math.max(0.001, sp.depth), sp.sharp, sp.rim, sp.inner]; this.pageUsed[mm.page] = this.frame; }
      else if (v.nd.blend !== "add" && !NO_LIGHT.test(v.nd.name) && !(v.nd.glow && v.nd.glow.strength > 0)) sfa = GLOB;      // takes the global light (emissive parts - lamps, flames, light shapes - do not)
      const ue = v.under ? this.entries.get(v.under) : undefined;
      if (ue && !this.entries.has(v.key)) push(v.m, ue.x0, ue.y0, ue.w, ue.h, ue.slot, v.o, v.o, v.o, v.o, BLEND_CODE[v.nd.blend ?? "normal"] ?? 0, haze, undefined, v.seed, la, v.fade, v.fx, sfa, v.cid ?? 0);
      if (e) push(v.m, e.x0, e.y0, e.w, e.h, e.slot, v.o, v.o, v.o, v.o, v.wa ? WATER : BLEND_CODE[v.nd.blend ?? "normal"] ?? 0, haze, v.sw, v.seed, v.wa ?? la, v.fade, v.fx, sfa, v.cid ?? 0, v.wp);
    }
    // light halos: the visible glow of each light in the air (additive, gets bloom too)
    if (scene.lights?.some((L) => L.on && L.halo > 0)) {
      const hk = "__halo@1";
      if (!this.entries.has(hk) && typeof OffscreenCanvas !== "undefined") { const { res } = rasterBatch([{ key: hk, geom: { type: "ellipse", rx: 64, ry: 64 }, fill: { type: "radial", cx: 0, cy: 0, r: 64, stops: [{ at: 0, color: "#ffffff" }, { at: 0.18, color: "#ffffff70" }, { at: 0.5, color: "#ffffff1c" }, { at: 1, color: "#ffffff00" }] }, stroke: null, k: 1 }]); this.receive(res, true); }
      const he = this.entries.get(hk);
      if (he) for (const L of scene.lights ?? []) {
        if (!L.on || L.halo <= 0 || L.type === "sun") continue;
        const [x, y] = affApply(camL, L.x, L.y), S = (L.radius * camS * 0.4 * (L.haloSize ?? 1)) / 64, c = L.kelvin ? kelvinRGB(L.kelvin) : hex(L.color), a = Math.min(1, L.halo * L.intensity * 0.55);
        const sx = L.type === "area" ? S * Math.max(0.3, (L.w ?? 400) / Math.max(1, L.radius)) : S, sy = L.type === "area" ? S * Math.max(0.3, (L.h ?? 200) / Math.max(1, L.radius)) : S / Math.max(0.05, L.aspect ?? 1), rr = ((L.rot ?? 0) * Math.PI) / 180, co = Math.cos(rr), si = Math.sin(rr);
        push([sx * co, sx * si, -sy * si, sy * co, x, y], he.x0, he.y0, he.w, he.h, he.slot, c[0] * a, c[1] * a, c[2] * a, a, BLEND_CODE.add, 0);
      }
    }
    const drawn = vis.length, sceneN = n; if (dof) while (dof.length < n) dof.push(0);      // (light halos: in the air, as they are)
    if (this.showFrame) {
      // dim everything outside the frame (4 rects), then a 1-px border: drawn after the post effects
      const hw = css0 / 2 / view0.zoom, hh = cssH0 / 2 / view0.zoom, vx0 = view0.cx - hw, vy0 = view0.cy - hh, vx1 = view0.cx + hw, vy1 = view0.cy + hh, px = 1 / view0.zoom;
      const dim = (x0: number, y0: number, x1: number, y1: number) => { if (x1 > x0 && y1 > y0) rect(x0, y0, x1 - x0, y1 - y0, 0.118, 0.118, 0.133, 0.62); };
      dim(vx0, vy0, vx1, Math.min(0, vy1)); dim(vx0, Math.max(fh, vy0), vx1, vy1); dim(vx0, 0, Math.min(0, vx1), fh); dim(Math.max(fw, vx0), 0, vx1, fh);
      for (const [x, y, w, h] of [[0, 0, fw, px], [0, fh - px, fw, px], [0, 0, px, fh], [fw - px, 0, px, fh]]) rect(x, y, w, h, 1, 1, 1, 0.35);
    }
    // 4) draw: scene into the post framebuffer when an effect is on, else straight to the screen
    const lookP = look && look.grade.exposure !== 0 ? { ...look, grade: { ...look.grade, exposure: 0 } } : look;      // exposure is the global light, applied in the scene shader
    this.globK = look ? Math.pow(2, look.grade.exposure) : 1;
    const usePost = lookActive(lookP) || (this.post.hdr && (nl > 0 || mapUse.size > 0 || !!scene.lights?.some((q) => q.on)));      // lights / maps: through the HDR light buffer
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, n * FLOATS), gl.STREAM_DRAW);
    // real shadows (9f): the lights that have them + the shadow passes (before the scene is drawn)
    const occ = this.occU; occ.P.fill(0); occ.O.fill(0); occ.on = false;
    if (castIds.size) for (let i = 0; i < nl; i++) {
      const q = LT[i], oc = q.light?.occ; if (!oc?.on) continue;
      occ.P.set([(q.x - view.cx) * pxPerUnit + W / 2, (q.y - view.cy) * pxPerUnit + H / 2, q.r * pxPerUnit, 0], i * 4);
      occ.O.set([Math.max(0, Math.min(1, oc.strength ?? 0.85)), Math.max(0, oc.soft ?? 0.3) * 0.7, 1, 0], i * 4); occ.on = true;
    }
    if (occ.on) this.shadowPasses(sceneN, W, H, pxPerUnit, view, time);
    const mainFb = usePost || VM ? this.post.begin(W, H, !usePost) : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, mainFb);
    gl.viewport(0, 0, W, H);
    const [r0, g0, b0] = hex(this.background);
    gl.clearColor(r0, g0, b0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const [hr, hg, hb] = hex(look?.haze.color ?? "#ffffff");
    this.drawingHdr = usePost && this.post.hdr;
    let calls = 0, from = 0;
    // blur by depth: neighbours that are equally soft are drawn on one clear picture, blurred and laid over (core/camera.ts softRuns)
    const runsD = dof ? softRuns(dof, this.blends) : null; let soft = 0, softBack = false, swaps = 0, locked = false;
    const setSoft = (r: number, back = false) => { if (locked || (r > 0 === soft > 0 && Math.abs(r - soft) <= Math.max(0.8, soft * 0.12)) || (r > 0 && swaps > 28)) return; if (soft > 0) { this.post.layerEnd(mainFb, W, H, soft, softBack); calls += 4; } soft = r; softBack = back; if (r > 0) { swaps++; this.post.layerBegin(W, H, !usePost); } else { gl.bindFramebuffer(gl.FRAMEBUFFER, mainFb); gl.viewport(0, 0, W, H); } gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.activeTexture(gl.TEXTURE0); };
    const seg = (a: number, b: number) => { if (b <= a) return; if (!runsD || locked) { calls += this.drawRange(a, b, W, H, pxPerUnit, view, [hr, hg, hb], time); return; } for (const q of runsD) { const i = Math.max(a, q.a), j = Math.min(b, q.b); if (j <= i) continue; setSoft(q.r, backAt >= q.a && backAt < q.b); calls += this.drawRange(i, j, W, H, pxPerUnit, view, [hr, hg, hb], time); } };
    const envs = new Map<Id, FxEnv>(), envOf = (nd: ShapeNode): FxEnv | undefined => { if (!SL) return undefined; const k = fxKey(scene, nd), g = fxG.get(k); if (!g) return undefined; let e = envs.get(k); if (!e) { const lamps = LT.slice(0, 8).filter((q) => q.fx !== k && (!q.light || (q.light.surf?.blend ?? "add") === "add")).map((q) => ({ x: q.x, y: q.y, r: q.r, I: q.I, col: q.col })); envs.set(k, (e = envFor(FM, ownOf(g.n.parent ? scene.nodes[g.n.parent] : g.n), SL, g.L, camL, lamps))); } return e; };
    let run: { r: RealFx; glob: number; env?: FxEnv }[] = [], runM = null as { key: string; tex: WebGLTexture } | null; const VW = { x: view.cx, y: view.cy, k: pxPerUnit }, maskOf = (nd: ShapeNode) => { const a = areaOf(nd); return cutsOff(a) ? (this.areas ??= new AreaMasks(gl)).get(scene, a, nd.depth, cam, W, H, VW) : null; };      // the "Real" layers of one effect are painted together (they light each other)
    let runR = 0; const flush = () => { if (!run.length) return; if (!run.some((q) => litDone.has(q.r))) lightReal(run.map((q) => q.r)); if (dof) setSoft(run.some((q) => q.r.water) ? 0 : runR); this.real ??= new RealGL(gl, () => this.onDirty()); calls += this.real.draw(run, W, H, { x: view.cx, y: view.cy, k: pxPerUnit }, [hr, hg, hb], this.drawingHdr, runM?.tex ?? null); run = []; gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.activeTexture(gl.TEXTURE0); };
    const hdr0 = this.drawingHdr; if (bnNow) parts.push({ at: sceneN, v: ordered[ordered.length - 1], mask: 0, burn: bnNow });
    for (const q of parts) {
      if (q.burn) { flush(); seg(from, q.at); from = q.at; this.burnG ??= new BurnGL(gl); if (q.open) { if (dof) { setSoft(softOf(q.v.nd)); locked = true; } this.burnG.begin(W, H); this.drawingHdr = false; } else { this.burnG.end(scene, q.burn, W, H, VW, time); this.drawingHdr = hdr0; locked = false; } gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.activeTexture(gl.TEXTURE0); calls++; continue; }
      const gm = marks.get(q.v); if (gm) { flush(); seg(from, q.at); from = q.at; this.groundG ??= new GroundGL(gl); if (dof) setSoft(softOf(q.v.nd)); calls += this.groundG.draw(gm.M, W, H, VW, SL ? SL.sky.map((c) => c * (0.35 + 0.65 * SL!.day)) : [1, 1, 1], time, gm.paint, this.globK); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.activeTexture(gl.TEXTURE0); continue; }
      const d0 = fxD.has(q.v) ? fxD.get(q.v)! : q.v.em !== undefined && !q.v.sx ? drawnAt(scene, q.v.nd, q.v.em!, cam, q.v.o, hazeK) : null; if (q.at > from || !d0?.real) flush();
      seg(from, q.at); from = q.at;
      if (q.v.sx) {
        const n0 = q.v.nd, fx = sfxOf(n0)!, tr = scene.anim?.tracks[n0.id], Mx = affMul(camAff(cam, fw, fh, n0.depth), q.v.m); this.sfx ??= new ShaderFxGL(gl); if (dof) setSoft(softOf(n0));
        fx.passes.forEach((ps, pi) => { if (!!ps.front !== q.v.sx!.front) return; const val = (k: string) => { const ks = tr?.[SXK + pi + "." + k]; const v = Number((ks?.length ? valueAt(ks, q.v.sx!.t * fpsA) : undefined) ?? sfxVal(ps, k)); return k === "amt" ? sfxAmount(ps, v, q.v.sx!.t * fpsA) : v; };
          calls += this.sfx!.draw(scene, n0.id, ps, val, Mx, q.v.sx!.t, fpsA, q.v.o, W, H, { x: view.cx, y: view.cy, k: pxPerUnit }, this.globK); });
        gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.activeTexture(gl.TEXTURE0); continue;
      }
      const d = d0; if (!d) continue; const mk = maskOf(q.v.nd); if (d.real) { if (run.length && ((dof && Math.abs(softOf(q.v.nd) - runR) > 0.5) || !!run[0].r.soft !== !!d.real.soft || runM?.key !== mk?.key)) flush(); runM = mk; runR = softOf(q.v.nd); const env = envOf(q.v.nd), hf = split.get(q.v); if (hf !== undefined && !litDone.has(d.real)) { const G = fxG.get(fxKey(scene, q.v.nd))!.L; lightReal(G); for (const r of G) litDone.add(r); }      // (both halves shade each other)
        const rr = hf === undefined || hf === 2 ? d.real : halves(d.real, d.rk)[hf]; if (!rr) continue; if (hf !== undefined) litDone.add(rr); run.push({ r: rr, glob: d.lit ? this.globK : 1, env }); this.particles += d.n; continue; }
      if (dof) setSoft(softOf(q.v.nd)); if (mk) (this.apart ??= new ApartLayer(gl)).begin(W, H);
      this.parts ??= new ParticleGL(gl); this.parts.time = q.v.em!; calls += this.parts.draw(scene, d, emitOf(q.v.nd)!.pics, W, H, { x: view.cx, y: view.cy, k: pxPerUnit }, [hr, hg, hb], this.globK, this.lightU, q.mask); this.particles += d.n; if (mk) this.apart!.through(mk.tex, W, H);
      gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.activeTexture(gl.TEXTURE0);
    }
    flush(); seg(from, sceneN); setSoft(0);
    this.drawingHdr = false;
    if (VM) { this.post.turn(W0, H0, turnA, !usePost); calls++; }
    if (usePost) {
      this.post.finish(lookP!, W0, H0, { cx: view0.cx, cy: view0.cy, pxPerUnit: view0.zoom * dpr }, fw, fh);
      calls += 1;
    }
    if (usePost || VM) {
      gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W0, H0);
    }
    if (n > sceneN) calls += this.drawRange(sceneN, n, W0, H0, view0.zoom * dpr, view0, [hr, hg, hb], time);
    this.stats = { ms: performance.now() - T0, items: count, drawn, calls, queued: this.pool.queued + (this.real?.waiting ?? 0), pages: this.atlas.pages.length, textures: this.entries.size, sync, post: usePost, gpu: gpuN };
    return this.stats;
  }

  // draw instances [a, b): one instanced call per run of the same blend mode (and sway / no sway)
  // real shadows (9f): 1) the shadow casters' art into a half-size mask (red = caster id); 2) per light, per direction (1024): the distance to
  // the first blocker, its id and the distance to the next other blocker (FSP). The lighting reads it (uPol, texture unit 3).
  private shadowPasses(n: number, W: number, H: number, pxPerUnit: number, view: View, time: number) {
    const gl = this.gl, ow = Math.max(1, W >> 1), oh = Math.max(1, H >> 1);
    const mk = (w: number, h: number, fmt: number, wrapS: number) => { const tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, wrapS], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const fb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { tex, fb }; };
    if (!this.occT || this.occT.w !== ow || this.occT.h !== oh) { if (this.occT) { gl.deleteTexture(this.occT.tex); gl.deleteFramebuffer(this.occT.fb); } this.occT = { ...mk(ow, oh, gl.RGBA8, gl.CLAMP_TO_EDGE), w: ow, h: oh }; }
    if (!this.polT) this.polT = mk(1024, 8, this.post.hdr ? gl.RGBA16F : gl.RGBA8, gl.REPEAT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.occT.fb); gl.viewport(0, 0, ow, oh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.BLEND);
    gl.useProgram(this.progO); const L = this.locO;
    gl.uniform3f(L.uView, pxPerUnit, view.cx, view.cy); gl.uniform2f(L.uSize, W, H); gl.uniform1i(L.uTex, 0); gl.uniform1f(L.uTime, time);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    const sizes = [3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4], offs = [0, 3, 6, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50];
    for (let loc = 0; loc < 14; loc++) gl.vertexAttribPointer(loc, sizes[loc], gl.FLOAT, false, FLOATS * 4, offs[loc] * 4);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.polT.fb); gl.viewport(0, 0, 1024, 8);
    gl.useProgram(this.progP); gl.bindVertexArray(this.vaoP);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.occT.tex);
    gl.uniform1i(this.locP.uOcc, 2); gl.uniform4fv(this.locP.uOcP, this.occU.P); gl.uniform2f(this.locP.uScr, W, H);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.polT.tex); gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
  }
  private drawRange(a: number, b: number, W: number, H: number, pxPerUnit: number, view: View, haze: number[], time: number): number {
    const gl = this.gl;
    let calls = 0;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    for (let i = a; i < b;) {
      let j = i + 1;
      while (j < b && this.blends[j] === this.blends[i]) j++;
      const mode = this.blends[i], x = mode >= 4;
      const prog = x ? this.progX : this.prog, L = x ? this.locX : this.loc;
      if (x) {      // copy what is drawn so far into the backdrop texture
        const hf = this.drawingHdr;      // the HDR buffer can only be copied into a float texture
        if (!this.back || this.back.w !== W || this.back.h !== H || this.back.hdr !== hf) {
          if (this.back) gl.deleteTexture(this.back.tex);
          const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, hf ? gl.RGBA16F : gl.RGB8, W, H);      // RGB: the screen has no alpha channel (a copy into RGBA would fail)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
          this.back = { tex: t, w: W, h: H, hdr: hf };
        }
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.back.tex); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, W, H);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.useProgram(prog);
      gl.uniform3f(L.uView, pxPerUnit, view.cx, view.cy); gl.uniform2f(L.uSize, W, H); gl.uniform1i(L.uTex, 0); gl.uniform3f(L.uHaze, haze[0], haze[1], haze[2]); gl.uniform1f(L.uTime, time);
      if (!x) { const LU = this.lightU; gl.uniform1i(L.uNL, LU.n); gl.uniform4fv(L.uLP, LU.P); gl.uniform3fv(L.uLC, LU.C); gl.uniform4fv(L.uLS, LU.S); gl.uniform4fv(L.uLX, LU.X); gl.uniform4fv(L.uLY, LU.Y); gl.uniform3f(L.uRimC, LU.rim[0], LU.rim[1], LU.rim[2]); gl.uniform4fv(L.uKey, LU.K); gl.uniform4fv(L.uKeyR, LU.KR); gl.uniform4fv(L.uAmb, LU.A); gl.uniform4fv(L.uLB, LU.B); gl.uniform1i(L.uMapView, this.mapView); gl.uniform1f(L.uGlob, this.globK); gl.uniform1i(L.uPol, 3); gl.uniform4fv(L.uOcP, this.occU.P); gl.uniform4fv(L.uOc, this.occU.O); }
      if (x) { gl.uniform1i(L.uBack, 1); gl.uniform1i(L.uMode, mode === 4 ? 0 : mode === 5 ? 1 : 2); gl.uniform1f(L.uGlob, this.globK); gl.disable(gl.BLEND); }
      else {
        gl.enable(gl.BLEND);
        if (mode === 1) gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
        else if (mode === 2) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
        else if (mode === 3) gl.blendFunc(gl.ONE, gl.ONE);
        else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      const sizes = [3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4], offs = [0, 3, 6, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50];
      for (let loc = 0; loc < 14; loc++) gl.vertexAttribPointer(loc, sizes[loc], gl.FLOAT, false, FLOATS * 4, (i * FLOATS + offs[loc]) * 4);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, j - i);
      calls++; i = j;
    }
    return calls;
  }
  async idle() { await this.pool.idle(); await this.real?.idle(); for (let i = 0; i < 200 && this.mapQ.size; i++) await new Promise((r) => setTimeout(r, 25)); }
  // ---- object maps (9d) ----
  private globK = 1;
  private real: RealGL | null = null; private areas: AreaMasks | null = null; private burnG: BurnGL | null = null; private groundG: GroundGL | null = null; private apart: ApartLayer | null = null; private parts: ParticleGL | null = null; private sfx: ShaderFxGL | null = null;
  particles = 0;      // VFX particles in the last frame
  private maxTex = 4096;
  mapView = 0;      // 0 = lit colour, 1 = show the normal maps, 2 = show the masks
  private mapLast = new Map<Id, string>();
  private mapMeta = new Map<string, { s: number; x0: number; y0: number; W: number }>();
  private mapQ = new Map<string, { art: MapArt; spec: MapSpec; res: number; full?: MapArt["box"] }>();
  private mapFor(scene: Scene, mp: { spec: MapSpec; oid: Id; oW: Aff }, ppu: number): { B: Aff; page: number; du: number } | null {
    const mt0 = /^([^@#]+)(?:@([^#]+))?(?:#(.+))?$/.exec(mp.oid), owner = mt0 ? scene.nodes[mt0[1]] : undefined; if (!owner || !mt0) return null;
    const art = mapArt(scene, owner, mt0[2], mt0[3]); if (!art) return null;
    const sp = mp.spec, res = mapRes(Math.max(art.box.x1 - art.box.x0, art.box.y1 - art.box.y0) * affScale(mp.oW) * ppu);
    const texWait = [sp.normalTex, sp.maskTex, sp.paintN, sp.paintM].some((t) => t && !this.texOk(scene, t));
    const key = "M|" + art.sig + "|" + [sp.detail, sp.rimW, sp.normalTex ?? "", sp.maskTex ?? "", sp.flipG ? 1 : 0, sp.painted === false ? 0 : 1, sp.paintN ?? "", sp.paintM ?? "", sp.paintK ?? 1, sp.paintKM ?? 1, res].join(",") + "@0";
    let use = key;
    if (!this.entries.has(key) || !this.mapMeta.has(key)) {
      if (!texWait && !this.mapQ.has(key)) this.mapQ.set(key, { art, spec: sp, res, full: sp.paintN || sp.paintM ? mapArt(scene, owner)?.box : undefined });
      const last = this.mapLast.get(mp.oid); if (!last || !this.entries.has(last) || !this.mapMeta.has(last)) return null;
      use = last;
    } else this.mapLast.set(mp.oid, key);
    const e = this.entries.get(use)!, mt = this.mapMeta.get(use)!, sz = this.atlas.size, k = mt.s / sz;
    return { B: [k, 0, 0, k, (e.slot.x - mt.x0 * mt.s) / sz, (e.slot.y - mt.y0 * mt.s) / sz], page: e.slot.page, du: mt.W / sz };
  }
  // make queued maps for up to ~12 ms; true if any was made
  private runMaps(): boolean {
    const T = performance.now(); let made = false;
    for (const [key, j] of this.mapQ) {
      this.mapQ.delete(key);
      const out = renderMaps(j.art, j.spec, j.res, j.full); if (!out) continue;
      let slot = this.atlas.alloc(out.W * 2, out.H);
      while (!slot && this.evict()) slot = this.atlas.alloc(out.W * 2, out.H);
      if (!slot) continue;
      this.upload(slot, out.data);
      this.entries.set(key, { slot, x0: 0, y0: 0, w: 1, h: 1 }); this.mapMeta.set(key, { s: out.s, x0: out.x0, y0: out.y0, W: out.W }); made = true;
      if (performance.now() - T > 12) break;
    }
    if (this.mapQ.size) this.onDirty();
    return made;
  }
  dispose() { this.pool.dispose(); if (this.aside) this.gl.deleteTexture(this.aside); this.aside = null; this.areas?.dispose(); this.areas = null; this.apart?.dispose(); this.apart = null; this.burnG?.dispose(); this.burnG = null; this.groundG?.dispose(); this.groundG = null; this.real?.dispose(); this.real = null; }
}
