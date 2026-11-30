// Imported sound files (data URLs in scene.audio.assets) decoded to samples once, shared by playback, waveforms and export.
import type { PCM } from "../core/audio";
const done = new Map<string, PCM>(), pending = new Map<string, Promise<PCM | null>>();
export function decoded(asset: string): PCM | null { return done.get(asset) ?? null; }
export function decodeAsset(asset: string, dataUrl: string): Promise<PCM | null> {
  const hit = done.get(asset); if (hit) return Promise.resolve(hit);
  let p = pending.get(asset);
  if (!p) {
    p = (async () => {
      try {
        const buf = await (await fetch(dataUrl)).arrayBuffer(), Ctx = (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext; if (!Ctx) return null;
        const ab = await new Ctx(2, 1, 48000).decodeAudioData(buf), ch: Float32Array[] = [];
        for (let c = 0; c < Math.min(2, ab.numberOfChannels); c++) ch.push(new Float32Array(ab.getChannelData(c)));
        const pcm = { ch, sr: ab.sampleRate }; done.set(asset, pcm); return pcm;
      } catch { return null; }
    })();
    pending.set(asset, p);
  }
  return p;
}
