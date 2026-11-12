// Cut a flat colour out of an image (the magenta the environment layers are generated on): the key colour is
// measured from the image's own corners (generators rarely give pure #FF00FF), a matte from how magenta each pixel
// is, then the edge is choked (tinted rim pixels next to the cut go) and the magenta cast is taken out of
// everything near the cut, so no pink outline is left. Only when the corners really are that colour; other images
// come back unchanged.
export function keyPixels(px: Uint8ClampedArray, w: number, h: number, rgb: [number, number, number] = [255, 0, 255]): boolean {
  const at = (x: number, y: number) => (y * w + x) * 4;
  // key colour: the corner patches that are magenta-ish
  const samples: number[][] = [];
  for (const [cx, cy] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = Math.min(w - 1, Math.max(0, cx + dx)), y = Math.min(h - 1, Math.max(0, cy + dy)), i = at(x, y);
      if (Math.hypot(px[i] - rgb[0], px[i + 1] - rgb[1], px[i + 2] - rgb[2]) < 130) samples.push([px[i], px[i + 1], px[i + 2]]);
    }
  }
  if (samples.length < 81 * 2) return false;                     // at least two corners
  const K = [0, 1, 2].map((c) => samples.reduce((s, q) => s + q[c], 0) / samples.length);
  const mK = Math.min(K[0], K[2]) - K[1];                         // how magenta the key is
  if (mK < 60) return false;
  const n = w * h, alpha = new Float32Array(n), mag = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const m = Math.min(px[i], px[i + 2]) - px[i + 1];
    mag[p] = m;
    // fully key-coloured -> 0, no magenta -> 1; the colour distance keeps dark / light purples in the art
    const dist = Math.hypot(px[i] - K[0], px[i + 1] - K[1], px[i + 2] - K[2]);
    const byMag = Math.max(0, Math.min(1, (mK * 0.82 - m) / (mK * 0.5)));
    const byDist = Math.max(0, Math.min(1, (dist - 40) / 90));
    alpha[p] = Math.max(byMag, byDist) * (px[i + 3] / 255);
  }
  // near the cut: within 3 px of a (mostly) transparent pixel
  const hole = new Uint8Array(n);
  for (let p = 0; p < n; p++) hole[p] = alpha[p] < 0.5 ? 1 : 0;
  const near = new Uint8Array(n), tmp = new Uint8Array(n), R = 3;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let k = -R; k <= R && !v; k++) { const xx = x + k; if (xx >= 0 && xx < w && hole[y * w + xx]) v = 1; } tmp[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let k = -R; k <= R && !v; k++) { const yy = y + k; if (yy >= 0 && yy < h && tmp[yy * w + x]) v = 1; } near[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, i = p * 4;
    let a = alpha[p];
    if (near[p] && a > 0) {
      const m = mag[p];
      // choke: a rim pixel still tinted with the key, touching the hole, goes (dark lines of the art have no tint and stay)
      if (m > mK * 0.2) {
        let touch = false;
        for (let dy = -1; dy <= 1 && !touch; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && hole[yy * w + xx]) { touch = true; break; } }
        if (touch) a *= Math.max(0, 1 - (m - mK * 0.2) / (mK * 0.25));
      }
      // despill: take the magenta cast out (red and blue no higher than green plus their own difference)
      if (m > 0) { px[i] = Math.max(0, px[i] - m); px[i + 2] = Math.max(0, px[i + 2] - m); }
    }
    px[i + 3] = Math.round(a * 255);
  }
  return true;
}

export async function keyOut(src: string, rgb: [number, number, number] = [255, 0, 255]): Promise<{ src: string; w: number; h: number; keyed: boolean }> {
  const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("image did not load")); i.src = src; });
  const w = im.naturalWidth, h = im.naturalHeight;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, w, h);
  if (!keyPixels(d.data, w, h, rgb)) return { src, w, h, keyed: false };
  x.putImageData(d, 0, 0);
  return { src: c.toDataURL("image/png"), w, h, keyed: true };
}
