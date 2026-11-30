// Built-in fonts (owner round 7, Text Motion): open-licence fonts shipped with the app (src/assets/fonts, licences next to them), loaded
// into the page and into every raster worker, so text looks the same everywhere and works offline. Your own font files can be added
// (scene.fonts, saved inside the file) the same way.
export interface FontDef { id: string; family: string; label: string; kind: "display" | "comic" | "condensed" | "serif" | "blackletter" | "hand" | "type" | "retro" | "clean"; faces: { file: string; weight: number; style: "normal" | "italic" }[] }
export const FONTS: FontDef[] = [
  { id: "luckiest", family: "T2 Luckiest Guy", label: "Luckiest Guy (cartoon)", kind: "display", faces: [{ file: "luckiest-guy-latin-400-normal", weight: 400, style: "normal" }] },
  { id: "bangers", family: "T2 Bangers", label: "Bangers (comic)", kind: "comic", faces: [{ file: "bangers-latin-400-normal", weight: 400, style: "normal" }] },
  { id: "anton", family: "T2 Anton", label: "Anton (impact)", kind: "condensed", faces: [{ file: "anton-latin-400-normal", weight: 400, style: "normal" }] },
  { id: "bebas", family: "T2 Bebas Neue", label: "Bebas Neue (tall caps)", kind: "condensed", faces: [{ file: "bebas-neue-latin-400-normal", weight: 400, style: "normal" }] },
  { id: "oswald", family: "T2 Oswald", label: "Oswald (bold condensed)", kind: "condensed", faces: [{ file: "oswald-latin-700-normal", weight: 700, style: "normal" }] },
  { id: "alegreya-sc", family: "T2 Alegreya SC", label: "Alegreya SC (serif caps)", kind: "serif", faces: [{ file: "alegreya-sc-latin-700-normal", weight: 700, style: "normal" }, { file: "alegreya-sc-latin-400-normal", weight: 400, style: "normal" }] },
  { id: "alegreya", family: "T2 Alegreya", label: "Alegreya (serif, italic asides)", kind: "serif", faces: [{ file: "alegreya-latin-700-normal", weight: 700, style: "normal" }, { file: "alegreya-latin-400-italic", weight: 400, style: "italic" }] },
  { id: "cinzel", family: "T2 Cinzel", label: "Cinzel (classical)", kind: "serif", faces: [{ file: "cinzel-latin-700-normal", weight: 700, style: "normal" }] },
  { id: "fraktur", family: "T2 UnifrakturMaguntia", label: "Unifraktur (blackletter)", kind: "blackletter", faces: [{ file: "unifrakturmaguntia-latin-400-normal", weight: 400, style: "normal" }] },
  { id: "caveat", family: "T2 Caveat", label: "Caveat (handwriting)", kind: "hand", faces: [{ file: "caveat-latin-700-normal", weight: 700, style: "normal" }] },
  { id: "marker", family: "T2 Permanent Marker", label: "Permanent Marker", kind: "hand", faces: [{ file: "permanent-marker-latin-400-normal", weight: 400, style: "normal" }] },
  { id: "typewriter", family: "T2 Special Elite", label: "Special Elite (typewriter)", kind: "type", faces: [{ file: "special-elite-latin-400-normal", weight: 400, style: "normal" }] },
  { id: "monoton", family: "T2 Monoton", label: "Monoton (retro neon)", kind: "retro", faces: [{ file: "monoton-latin-400-normal", weight: 400, style: "normal" }] },
  { id: "rubik", family: "T2 Rubik", label: "Rubik (clean)", kind: "clean", faces: [{ file: "rubik-latin-800-normal", weight: 800, style: "normal" }, { file: "rubik-latin-500-normal", weight: 500, style: "normal" }] },
];
export const fontCss = (id: string | undefined): string => { const f = FONTS.find((q) => q.id === id); return f ? `'${f.family}', system-ui, sans-serif` : id ? `'${id}', system-ui, sans-serif` : "system-ui, 'Segoe UI', sans-serif"; };
const urlOf = (file: string) => new URL(`../assets/fonts/${file}.woff2`, import.meta.url).href;
type FaceSet = { add(f: FontFace): void };
// load the built-in fonts into a document / worker font set (resolves when all are ready; a failed font just falls back)
export function loadBuiltinFonts(set: FaceSet): Promise<void> {
  if (typeof FontFace === "undefined") return Promise.resolve();
  const all = FONTS.flatMap((f) => f.faces.map((fc) => new FontFace(f.family, `url(${urlOf(fc.file)})`, { weight: String(fc.weight), style: fc.style }).load().then((ff) => set.add(ff)).catch(() => undefined)));
  return Promise.all(all).then(() => undefined);
}
// a user font (data URL of a .ttf / .otf / .woff / .woff2) under a family name
export function loadUserFont(set: FaceSet, family: string, dataUrl: string): Promise<void> {
  if (typeof FontFace === "undefined") return Promise.resolve();
  return fetch(dataUrl).then((r) => r.arrayBuffer()).then((buf) => new FontFace(family, buf).load()).then((ff) => set.add(ff)).catch(() => undefined);
}
let epoch = 0; const subs = new Set<() => void>();
export const fontEpoch = () => epoch;      // bumps when fonts finish loading (text measures are redone)
export const onFontsChanged = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function fontsChanged() { epoch++; subs.forEach((f) => f()); }
