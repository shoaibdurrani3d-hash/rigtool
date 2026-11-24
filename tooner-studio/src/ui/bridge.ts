// Desktop bridge (Electron preload). Falls back to browser file APIs when
// running in a plain browser (development / tests).
export interface ExportAudio { data: ArrayBuffer; ext: string; start: number; offset: number; dur: number; volume: number }
export interface ExportOptions { format: "png" | "mp4" | "prores" | "webm" | "gif"; width: number; height: number; fps: number; transparent: boolean; name: string; audio?: ExportAudio[]; t0?: number; duration?: number; outPath?: string; aa?: number; motionBlur?: number; shutter?: number; quality?: "standard" | "high" | "max"; honourSolo?: boolean }   // outPath: Tooner Render writes there without asking; aa: supersampling (1-4); motionBlur: samples per frame (1 = off); quality: video encoder preset
// 14C stage 2: offline AI (models run in the desktop app with onnxruntime; DirectML uses the GPU on Windows)
export type AiModelName = "depth" | "inpaint";
export interface AiModelStatus { name: AiModelName; title: string; mb: number; use: string; present: boolean; bytes: number }
export interface AiTensor { type: "float32" | "uint8" | "int32" | "int64" | "bool" | "float64"; dims: number[]; data: ArrayBuffer | ArrayBufferView }
export type AiResult<T> = { ok: true; value: T } | { ok: false; error: string };
export interface AiBridge {
  status(): Promise<AiResult<AiModelStatus[]>>;
  download(name: AiModelName): Promise<AiResult<AiModelStatus>>;
  pick(name: AiModelName): Promise<AiResult<AiModelStatus | null>>;
  info(name: AiModelName): Promise<AiResult<{ inputNames: string[]; outputNames: string[]; provider: string }>>;
  run(name: AiModelName, feeds: Record<string, AiTensor>): Promise<AiResult<{ outputs: Record<string, { type: string; dims: number[]; data: ArrayBuffer }>; provider: string }>>;
  onProgress(cb: (p: { name: AiModelName; got: number; total: number }) => void): () => void;
}
export interface ToonerBridge {
  ai?: AiBridge;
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
