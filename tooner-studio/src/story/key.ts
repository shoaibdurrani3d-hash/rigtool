// Cut a flat colour out of an image (magenta #FF00FF by default, the colour the environment layers
// are generated on): soft edge, and the colour's spill removed from the edges. Only when the image's
// corners really are that colour; other images come back unchanged.
export async function keyOut(src: string, rgb: [number, number, number] = [255, 0, 255]): Promise<{ src: string; w: number; h: number; keyed: boolean }> {
  const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("image did not load")); i.src = src; });
  const w = im.naturalWidth, h = im.naturalHeight;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, w, h), px = d.data;
  const near = (i: number) => Math.hypot(px[i] - rgb[0], px[i + 1] - rgb[1], px[i + 2] - rgb[2]);
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + w - 1) * 4];
  if (corners.filter((i) => near(i) < 90).length < 2) return { src, w, h, keyed: false };
  for (let i = 0; i < px.length; i += 4) {
    const dist = near(i);
    if (dist < 70) { px[i + 3] = 0; continue; }
    if (dist < 150) {
      const a = (dist - 70) / 80;                       // soft edge
      px[i + 3] = Math.round(px[i + 3] * a);
      // despill magenta: pull red and blue down toward green
      const g = px[i + 1]; px[i] = Math.round(px[i] * a + Math.min(px[i], g + 30) * (1 - a)); px[i + 2] = Math.round(px[i + 2] * a + Math.min(px[i + 2], g + 30) * (1 - a));
    }
  }
  x.putImageData(d, 0, 0);
  return { src: c.toDataURL("image/png"), w, h, keyed: true };
}
