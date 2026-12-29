import { useEffect, useRef, useState, type ChangeEvent } from "react";
import axios from "axios";
import {
  ArrowDownToLine,
  Check,
  Clock3,
  History,
  LoaderCircle,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import {
  downloadFileVersion,
  listFileVersions,
  restoreFileVersion,
  uploadFileVersion,
  type FileVersion,
  type StoredFile,
} from "../services/files";

interface FileVersionsDialogProps {
  file: StoredFile;
  onClose: () => void;
  onChanged: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<{ detail?: string }>(error)) {
    return error.response?.data?.detail ?? error.message;
  }
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export default function FileVersionsDialog({
  file,
  onClose,
  onChanged,
}: FileVersionsDialogProps) {
  const [versions, setVersions] = useState<FileVersion[]>([]);
  const [currentVersion, setCurrentVersion] = useState(file.current_version);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [activeVersionId, setActiveVersionId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const refreshVersions = async () => {
    const result = await listFileVersions(file.id);
    setVersions(result);
  };

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(async () => {
      try {
        const result = await listFileVersions(file.id);
        if (!cancelled) setVersions(result);
      } catch (loadError) {
        if (!cancelled) setError(getErrorMessage(loadError));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [file.id]);

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    if (!selected) return;
    setIsUploading(true);
    setError("");
    setNotice("");
    try {
      const created = await uploadFileVersion(file.id, selected);
      setCurrentVersion(created.version_number);
      await refreshVersions();
      onChanged();
      setNotice(`Version ${created.version_number} uploaded successfully.`);
    } catch (uploadError) {
      setError(getErrorMessage(uploadError));
    } finally {
      setIsUploading(false);
      event.target.value = "";
    }
  };

  const handleDownload = async (version: FileVersion) => {
    setActiveVersionId(version.id);
    setError("");
    try {
      const blob = await downloadFileVersion(file.id, version.id);
      const objectUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = file.original_name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
    } catch (downloadError) {
      setError(getErrorMessage(downloadError));
    } finally {
      setActiveVersionId("");
    }
  };

  const handleRestore = async (version: FileVersion) => {
    if (version.version_number === currentVersion) return;
    if (!window.confirm(`Restore version ${version.version_number}? This creates a new latest version and keeps the existing history.`)) return;
    setActiveVersionId(version.id);
    setError("");
    setNotice("");
    try {
      const restored = await restoreFileVersion(file.id, version.id);
      setCurrentVersion(restored.version_number);
      await refreshVersions();
      onChanged();
      setNotice(`Version ${version.version_number} restored as version ${restored.version_number}.`);
    } catch (restoreError) {
      setError(getErrorMessage(restoreError));
    } finally {
      setActiveVersionId("");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="file-versions-title"
        className="my-auto w-full max-w-2xl rounded-2xl border border-white/10 bg-[#101827] shadow-2xl shadow-black/40"
      >
        <header className="flex items-start justify-between border-b border-white/[0.07] px-6 py-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-400/10 text-indigo-200">
              <History size={19} />
            </span>
            <div className="min-w-0">
              <h2 id="file-versions-title" className="text-base font-semibold text-slate-100">Version history</h2>
              <p className="mt-1 max-w-md truncate text-xs text-slate-400">{file.original_name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close version history"
            className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.06] hover:text-white"
          >
            <X size={18} />
          </button>
        </header>

        <div className="space-y-5 p-6">
          <div className="flex flex-col gap-3 rounded-xl border border-indigo-400/15 bg-indigo-400/[0.05] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-slate-100">Keep every important revision</p>
              <p className="mt-1 text-xs leading-5 text-slate-400">Upload a newer copy, download an older version, or restore one as a new latest version.</p>
            </div>
            <div className="shrink-0">
              <input
                ref={uploadInputRef}
                type="file"
                className="hidden"
                onChange={handleUpload}
              />
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                disabled={isUploading}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-60"
              >
                {isUploading ? <LoaderCircle size={16} className="animate-spin" /> : <Upload size={16} />}
                Upload new version
              </button>
            </div>
          </div>

          {error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/[0.07] px-3 py-2 text-xs text-rose-200">{error}</p>}
          {notice && !error && <p role="status" className="text-xs text-emerald-200">{notice}</p>}

          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-200">All versions</h3>
              <span className="text-xs text-slate-500">{versions.length} {versions.length === 1 ? "version" : "versions"}</span>
            </div>
            {isLoading ? (
              <div className="flex items-center gap-2 py-8 text-xs text-slate-400">
                <LoaderCircle size={15} className="animate-spin" /> Loading version history…
              </div>
            ) : versions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-xs text-slate-500">No version history is available for this file.</p>
            ) : (
              <div className="max-h-[360px] space-y-2 overflow-y-auto">
                {versions.map((version) => {
                  const isCurrent = version.version_number === currentVersion;
                  const isWorking = activeVersionId === version.id;
                  return (
                    <div key={version.id} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-[#0b1220] px-3 py-3 sm:px-4">
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${isCurrent ? "bg-emerald-400/10 text-emerald-200" : "bg-white/[0.05] text-slate-400"}`}>
                        {isCurrent ? <Check size={17} /> : <Clock3 size={17} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-slate-200">Version {version.version_number}</p>
                          {isCurrent && <span className="rounded-full bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">Current</span>}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">{formatBytes(version.size_bytes)} · {formatDate(version.created_at)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDownload(version)}
                          disabled={Boolean(activeVersionId) || isUploading}
                          title="Download this version"
                          aria-label={`Download version ${version.version_number}`}
                          className="rounded-lg p-2 text-slate-400 hover:bg-indigo-400/10 hover:text-indigo-200 disabled:opacity-50"
                        >
                          {isWorking ? <LoaderCircle size={16} className="animate-spin" /> : <ArrowDownToLine size={16} />}
                        </button>
                        {!isCurrent && (
                          <button
                            type="button"
                            onClick={() => void handleRestore(version)}
                            disabled={Boolean(activeVersionId) || isUploading}
                            title="Restore as latest version"
                            aria-label={`Restore version ${version.version_number}`}
                            className="rounded-lg p-2 text-slate-400 hover:bg-emerald-400/10 hover:text-emerald-200 disabled:opacity-50"
                          >
                            <RotateCcw size={16} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
