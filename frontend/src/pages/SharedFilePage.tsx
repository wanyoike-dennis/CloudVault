import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import { AlertCircle, ArrowDownToLine, Cloud, File, LoaderCircle, ShieldCheck } from "lucide-react";
import { downloadSharedFile, getSharedFile, type SharedFile } from "../services/files";

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<{ detail?: string }>(error)) {
    return error.response?.data?.detail ?? "This share link is unavailable.";
  }
  return error instanceof Error ? error.message : "This share link is unavailable.";
}

export default function SharedFilePage() {
  const { token = "" } = useParams();
  const [file, setFile] = useState<SharedFile | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(async () => {
      try {
        const result = await getSharedFile(token);
        if (!cancelled) setFile(result);
      } catch (loadError) {
        if (!cancelled) setError(getErrorMessage(loadError));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleDownload = async () => {
    setIsDownloading(true);
    setError("");
    try {
      const blob = await downloadSharedFile(token);
      const objectUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = file?.original_name ?? "shared-file";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
    } catch (downloadError) {
      setError(getErrorMessage(downloadError));
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080d19] px-5 py-12 text-slate-100">
      <div className="w-full max-w-lg">
        <div className="mb-8 flex items-center justify-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white">
            <Cloud size={22} />
          </span>
          <span className="text-lg font-semibold tracking-tight">CloudVault</span>
        </div>
        <section className="rounded-3xl border border-white/[0.08] bg-[#101827] p-7 shadow-2xl shadow-black/20 sm:p-9">
          <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.08] text-emerald-200">
            <ShieldCheck size={23} />
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-300">Secure shared file</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Someone shared a file with you</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">This link provides read-only access. You can view the file details and download a copy.</p>

          {isLoading ? (
            <div className="flex items-center gap-3 py-12 text-sm text-slate-400">
              <LoaderCircle size={18} className="animate-spin" /> Checking share link…
            </div>
          ) : file ? (
            <div className="mt-7 rounded-2xl border border-white/[0.07] bg-[#0b1220] p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-400/10 text-indigo-200"><File size={20} /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-100">{file.original_name}</p>
                  <p className="mt-1 text-xs text-slate-500">{formatBytes(file.size_bytes)} · {file.mime_type ?? "Unknown file type"}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={isDownloading}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isDownloading ? <LoaderCircle size={17} className="animate-spin" /> : <ArrowDownToLine size={17} />}
                {isDownloading ? "Preparing download…" : "Download file"}
              </button>
            </div>
          ) : (
            <div className="mt-7 flex items-start gap-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.07] p-4 text-sm text-rose-200">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <p>{error || "This share link is invalid, expired, or has been revoked."}</p>
            </div>
          )}
          {error && file && (
            <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>
          )}
        </section>
        <p className="mt-6 text-center text-xs text-slate-600">Shared securely with CloudVault.</p>
      </div>
    </main>
  );
}
