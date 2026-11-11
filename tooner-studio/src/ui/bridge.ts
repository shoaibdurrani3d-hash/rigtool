// Desktop bridge (Electron preload). Falls back to browser file APIs when
// running in a plain browser (development / tests).
export interface ExportAudio { data: ArrayBuffer; ext: string; start: number; offset: number; dur: number; volume: number }
export interface ExportOptions { format: "png" | "mp4" | "prores" | "webm" | "gif"; width: number; height: number; fps: number; transparent: boolean; name: string; audio?: ExportAudio[]; t0?: number; duration?: number; outPath?: string }   // outPath: Tooner Render writes there without asking
export interface ToonerBridge {
  openProject(): Promise<{ path: string; text: string } | null>;
  saveProject(text: string, path: string | null, saveAs: boolean, name: string): Promise<string | null>;
  importImage(): Promise<{ name: string; dataUrl: string } | null>;
  importArt(): Promise<{ name: string; data: ArrayBuffer } | null>;
  importAudio(): Promise<{ name: string; dataUrl: string } | null>;
  exportBegin(o: ExportOptions): Promise<{ job: string; target: string } | null>;
  exportFrame(job: string, png: ArrayBuffer): Promise<void>;
  exportEnd(job: string): Promise<{ path: string; error?: string }>;
  exportCancel(job: string): Promise<void>;
  reveal(path: string): Promise<void>;
  isDesktop: true;
}
export const bridge: ToonerBridge | undefined = (window as unknown as { tooner?: ToonerBridge }).tooner;

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = accept;
    inp.onchange = () => resolve(inp.files && inp.files[0] ? inp.files[0] : null);
    inp.click();
  });
}
export function pickFiles(accept: string): Promise<File[]> {
  return new Promise((resolve) => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = accept; inp.multiple = true;
    inp.onchange = () => resolve(inp.files ? Array.from(inp.files) : []);
    inp.click();
  });
}
export function readAsDataURL(f: Blob): Promise<string> {
  return new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.readAsDataURL(f); });
}
export function download(name: string, data: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function imageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((r) => { const im = new Image(); im.onload = () => r({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => r({ w: 1920, h: 1080 }); im.src = src; });
}
