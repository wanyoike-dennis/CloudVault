import { useEffect, useState } from "react";
import { AlertCircle, File, LoaderCircle, X } from "lucide-react";

export interface PreviewFile {
  id: string;
  original_name: string;
  mime_type: string | null;
  size_bytes: number;
  loadBlob: () => Promise<Blob>;
}

const EXTENSION_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
  md: "text/markdown",
  html: "text/html",
  htm: "text/html",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

function resolveMimeType(file: PreviewFile): string {
  const reported = file.mime_type?.toLowerCase().split(";")[0].trim();
  if (reported && reported !== "application/octet-stream") return reported;
  const extension = file.original_name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_TYPES[extension] ?? reported ?? "application/octet-stream";
}

export function canPreviewFile(file: Pick<PreviewFile, "original_name" | "mime_type">): boolean {
  const mime = resolveMimeType({ ...file, id: "", size_bytes: 0, loadBlob: async () => new Blob() });
  return mime === "application/pdf"
    || mime.startsWith("image/")
    || mime.startsWith("audio/")
    || mime.startsWith("video/")
    || mime.startsWith("text/")
    || mime === "application/json"
    || mime === "application/xml";
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

interface FilePreviewDialogProps {
  file: PreviewFile;
  onClose: () => void;
}

export default function FilePreviewDialog({ file, onClose }: FilePreviewDialogProps) {
  const [objectUrl, setObjectUrl] = useState("");
  const [textContent, setTextContent] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const mimeType = resolveMimeType(file);
  const isText = mimeType.startsWith("text/") || mimeType === "application/json" || mimeType === "application/xml";

  useEffect(() => {
    let cancelled = false;
    let createdUrl = "";
    setIsLoading(true);
    setError("");
    setTextContent("");
    setObjectUrl("");

    void file.loadBlob().then(async (downloadedBlob) => {
      if (cancelled) return;
      const typedBlob = downloadedBlob.type && downloadedBlob.type !== "application/octet-stream"
        ? downloadedBlob
        : new Blob([downloadedBlob], { type: mimeType });
      if (isText) {
        const content = await typedBlob.text();
        if (!cancelled) setTextContent(content);
      } else {
        createdUrl = URL.createObjectURL(typedBlob);
        if (!cancelled) setObjectUrl(createdUrl);
      }
    }).catch((loadError: unknown) => {
      if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Unable to preview this file.");
    }).finally(() => {
      if (!cancelled) setIsLoading(false);
    });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [file.id, file.loadBlob, isText, mimeType]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section role="dialog" aria-modal="true" aria-label={`Preview ${file.original_name}`} className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0b1220] shadow-2xl shadow-black/50">
        <header className="flex shrink-0 items-center gap-3 border-b border-white/[0.08] px-4 py-3 sm:px-5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-400/10 text-indigo-200"><File size={18} /></span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold text-slate-100">{file.original_name}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{formatBytes(file.size_bytes)} · {mimeType}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close preview" className="rounded-lg p-2 text-slate-400 transition hover:bg-white/[0.07] hover:text-white"><X size={19} /></button>
        </header>
        <div className="flex min-h-[280px] flex-1 items-center justify-center overflow-auto bg-[#070b13] p-3 sm:p-6">
          {isLoading ? (
            <div className="flex items-center gap-3 text-sm text-slate-400"><LoaderCircle size={19} className="animate-spin" /> Preparing preview…</div>
          ) : error ? (
            <div role="alert" className="flex items-center gap-3 text-sm text-rose-300"><AlertCircle size={18} /> {error}</div>
          ) : mimeType.startsWith("image/") ? (
            <img src={objectUrl} alt={file.original_name} className="max-h-[76vh] max-w-full object-contain" />
          ) : mimeType === "application/pdf" ? (
            <iframe title={file.original_name} src={objectUrl} className="h-[76vh] w-full rounded-lg bg-white" />
          ) : mimeType.startsWith("video/") ? (
            <video src={objectUrl} controls autoPlay className="max-h-[76vh] max-w-full" />
          ) : mimeType.startsWith("audio/") ? (
            <audio src={objectUrl} controls className="w-full max-w-xl" />
          ) : isText ? (
            <pre className="max-h-[76vh] w-full overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[#0b1220] p-5 text-left font-mono text-xs leading-6 text-slate-200">{textContent}</pre>
          ) : (
            <p className="text-sm text-slate-400">Preview is not available for this file type.</p>
          )}
        </div>
      </section>
    </div>
  );
}
