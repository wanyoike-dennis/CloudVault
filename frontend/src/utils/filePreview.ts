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

export function resolveMimeType(file: Pick<PreviewFile, "original_name" | "mime_type">): string {
  const reported = file.mime_type?.toLowerCase().split(";")[0].trim();
  if (reported && reported !== "application/octet-stream") return reported;
  const extension = file.original_name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_TYPES[extension] ?? reported ?? "application/octet-stream";
}

export function canPreviewFile(file: Pick<PreviewFile, "original_name" | "mime_type">): boolean {
  const mime = resolveMimeType(file);
  return mime === "application/pdf"
    || mime.startsWith("image/")
    || mime.startsWith("audio/")
    || mime.startsWith("video/")
    || mime.startsWith("text/")
    || mime === "application/json"
    || mime === "application/xml";
}
